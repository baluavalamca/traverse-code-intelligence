const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const mcp = require("./research-mcp.cjs"),
  kb = require("./knowledge.cjs"),
  architect = require("./architect.cjs"),
  browser = require("./browser-lab.cjs");
const { Platform } = require("./platform.cjs"),
  { scanRepository } = require("./standards.cjs"),
  { runAgent } = require("./agents.cjs");
const { researchFixture } = require("./research-fixtures.cjs");
const codec = { encode: (s) => Buffer.from(s), decode: (b) => b.toString() };
async function workspace(action) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "traverse-research-"));
  try {
    const source = path.join(root, "source");
    await fs.mkdir(source);
    await fs.writeFile(
      path.join(source, "app.ts"),
      "export const ready=true;\n",
    );
    const platform = new Platform(path.join(root, "state"), codec, () => {}),
      repo = {
        id: "repo",
        name: "Fixture",
        commit: "fixture-commit",
        dependencies: [],
        features: [{ name: "app", paths: ["app.ts"] }],
        gaps: [],
        standards: await scanRepository(source),
      };
    platform.store.putRepo(source, repo);
    return await action(platform, repo, source);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
test("ten documented MCP adapters reject foreign endpoints, URL credentials and execution tools", () => {
  assert.equal(mcp.CATALOG.length, 10);
  assert.throws(
    () =>
      mcp.configFor({
        provider: "microsoft",
        endpoint: "https://attacker.invalid/mcp",
        enabled: true,
      }),
    /approved HTTPS/,
  );
  assert.throws(
    () =>
      mcp.configFor({
        provider: "microsoft",
        endpoint: "https://learn.microsoft.com/api/mcp?token=private",
      }),
    /credentials/,
  );
  assert.equal(mcp.researchTool({ name: "browser_run_code" }), false);
  assert.equal(mcp.researchTool({ name: "web_search_exa" }), true);
  assert.equal(
    mcp.researchTool({
      name: "search_and_delete",
      annotations: { destructiveHint: true },
    }),
    false,
  );
});
test("official MCP client discovers dynamic schemas, forwards authentication and withholds it from results", async () => {
  const fixture = await researchFixture();
  try {
    const config = {
        provider: "microsoft",
        endpoint: fixture.endpoint,
        enabled: true,
        transport: "http",
        auth: "bearer",
      },
      secret = "fixture-mcp-secret-123";
    const list = await mcp.discover(config, secret);
    assert.equal(list.tools.length, 2);
    assert.equal(
      list.tools.find((t) => t.name === "browser_run_code").allowed,
      false,
    );
    assert.ok(!JSON.stringify(list).includes(secret));
    const result = await mcp.call(config, secret, {
      tool: "microsoft_docs_search",
      args: { query: "SQL migration" },
      approved: true,
    });
    assert.ok(result.text.includes("SQL migration"));
    assert.ok(!JSON.stringify(result).includes(secret));
    assert.ok(
      fixture.calls.some((c) => c.headers.authorization === "Bearer " + secret),
    );
    await assert.rejects(
      mcp.call(config, secret, {
        tool: "browser_run_code",
        args: { code: "bad" },
        approved: true,
      }),
      /allowlist/,
    );
    await assert.rejects(
      mcp.call(config, secret, {
        tool: "microsoft_docs_search",
        args: {},
        approved: true,
      }),
      /error/,
    );
    await assert.rejects(
      mcp.call(config, secret, {
        tool: "microsoft_docs_search",
        args: { query: "x" },
        approved: false,
      }),
      /approve/,
    );
  } finally {
    await fixture.close();
  }
});
test("MCP credentials stay out of hydration while parallel search captures scoped evidence", () =>
  workspace(async (platform, repo) => {
    const fixture = await researchFixture({expectedConcurrent:3});
    try {
      for (const provider of ["microsoft", "exa", "tavily"])
        platform.setMCP({
          config: {
            provider,
            endpoint: fixture.endpoint,
            enabled: true,
            transport: "http",
            auth: "bearer",
          },
          token: "fixture-mcp-secret-123",
          persist: true,
        });
      await platform.discoverMCP("microsoft");
      const results = await platform.searchMCP(repo.id, {
        query: "SQL migration",
        providers: ["microsoft", "exa", "tavily"],
        approved: true,
      });
      assert.equal(results.length, 3);
      assert.ok(results.every((r) => !r.error));
      assert.ok(fixture.maxActive <= 3 && fixture.maxActive > 1);
      assert.ok(
        !JSON.stringify(platform.hydrate()).includes("fixture-mcp-secret-123"),
      );
      assert.ok(
        platform.store.state.research.every(
          (r) => r.repoId === repo.id && r.commit === repo.commit,
        ),
      );
      await platform.indexKnowledge(repo.id, {});
      const found = await platform.searchKnowledge(repo.id, {
        query: "SQL procedure parameters",
        limit: 3,
      });
      assert.ok(found.results.length);
      assert.ok(found.results.some((r) => r.trust === "external"));
      assert.ok(found.results.every((r) => r.trust !== "official"));
    } finally {
      await fixture.close();
    }
  }));
test("local retrieval respects freshness, source-file sharing and provenance for identical code", () => {
  const repo = { id: "r", commit: "c" },
    now = new Date().toISOString(),
    chunks = kb.documentsToChunks(
      [
        {
          title: "Stored procedure contract",
          text: "Stored procedure parameters and migration SQL contract",
          file: "one.ts",
          sensitivity: "source",
        },
        {
          title: "Stored procedure contract",
          text: "Stored procedure parameters and migration SQL contract",
          file: "two.ts",
          sensitivity: "source",
        },
        {
          title: "Old advice",
          text: "Stored procedure migration SQL contract",
          url: "https://learn.microsoft.com/old",
          source: "mcp",
          capturedAt: "2000-01-01",
        },
        {
          title: "Current migration",
          text: "Stored procedure parameters use typed contracts and compatibility tests.",
          url: "https://learn.microsoft.com/new",
          source: "mcp",
          capturedAt: now,
        },
      ],
      repo,
    ).chunks;
  assert.equal(chunks.length, 4);
  const index = { chunks, embedding: null };
  const safe = kb.retrieve(index, "procedure parameters", {
    allowedSourceFiles: [],
  });
  assert.equal(safe.results.length, 1);
  assert.equal(safe.results[0].title, "Current migration");
  const all = kb.retrieve(index, "procedure parameters", {
    includeStale: true,
  });
  assert.ok(all.results.some((r) => r.stale));
  assert.equal(kb.retrieve(index, "unfindableuniquevalue").results.length, 0);
});
test("embedding opt-in, batch limits and model-specific hybrid retrieval are enforced", async () => {
  const repo = { id: "r", commit: "c" },
    index = {
      chunks: kb.documentsToChunks(
        [
          {
            title: "Data contract",
            text: "SQL parameter contract and procedure migration",
          },
        ],
        repo,
      ).chunks,
      embedding: null,
    };
  const vector = new Array(256).fill(0);
  vector[0] = 1;
  const transport = async (texts) => ({
    data: texts.map((_, i) => ({ index: i, embedding: vector })),
    usage: { total_tokens: 10 },
  });
  await assert.rejects(
    kb.embedIndex(index, { allowShare: false }, null, null, transport),
    /Approve/,
  );
  const embedded = await kb.embedIndex(
    index,
    { allowShare: true, model: "text-embedding-3-small" },
    null,
    null,
    transport,
  );
  assert.equal(embedded.embedded, 1);
  assert.match(
    kb.retrieve(index, "unfindablevalue", {
      queryVector: vector,
      model: "text-embedding-3-small",
    }).algorithm,
    /semantic/,
  );
  assert.equal(
    kb.retrieve(index, "unfindablevalue", {
      queryVector: vector,
      model: "different",
    }).results.length,
    0,
  );
  await assert.rejects(
    kb.embedTexts(
      new Array(33).fill("x"),
      "text-embedding-3-small",
      null,
      null,
      transport,
    ),
    /budget/,
  );
});
test("metadata indexing excludes source by default and stale indexes require rebuilding", () =>
  workspace(async (platform, repo) => {
    await platform.indexKnowledge(repo.id, {});
    assert.ok(
      platform.store.state.knowledge[repo.id].chunks.every(
        (c) => c.sensitivity !== "source",
      ),
    );
    await platform.indexKnowledge(repo.id, { includeSource: true });
    assert.ok(
      platform.store.state.knowledge[repo.id].chunks.some(
        (c) => c.sensitivity === "source",
      ),
    );
    repo.standards.fingerprint = "changed";
    await assert.rejects(
      platform.searchKnowledge(repo.id, { query: "ready" }),
      /current evidence index/,
    );
  }));
test("architecture comparison exposes rating assumptions, alternatives and unresolved requirements", () => {
  const repo = {
      id: "r",
      commit: "c",
      dependencies: [],
      standards: {
        fingerprint: "f",
        coverage: { complete: true },
        summary: { errors: 0, warnings: 0 },
      },
    },
    plan = architect.recommend(repo, {
      goal: "Preserve SQL contracts while modernizing the application",
    });
  assert.equal(plan.alternatives.length, 4);
  assert.equal(plan.phases.length, 4);
  assert.ok(plan.gaps.some((g) => g.includes("scale")));
  assert.ok(plan.alternatives.every((a) => a.ratingOrigin.includes("default")));
  assert.match(architect.markdown(plan), /not measured|measured evidence/);
  assert.throws(
    () =>
      architect.recommend(repo, {
        goal: "Modernize code",
        weights: {
          continuity: 0,
          delivery: 0,
          maintainability: 0,
          dataSafety: 0,
          operability: 0,
          portability: 0,
        },
      }),
    /nonzero/,
  );
});
test("linked architecture requires a current owner review before migration application", () =>
  workspace(async (platform, repo, source) => {
    await platform.indexKnowledge(repo.id, {});
    const plan = await platform.architecture(repo.id, {
      goal: "Modernize the application while preserving source contracts",
    });
    const proposal = await platform.propose(repo.id, {
      changes: [
        {
          file: "app.ts",
          content: "export const ready=false;\n",
          reason: "Fixture code change",
        },
      ],
    });
    assert.equal(proposal.architecture.id, plan.id);
    await assert.rejects(
      platform.apply(proposal.id, {
        reviewer: "Owner",
        commit: repo.commit,
        confirm: true,
      }),
      /architecture decision/,
    );
    platform.reviewArchitecture(plan.id, {
      owner: "Owner",
      note: "Fixture architecture reviewed; external gates remain open.",
    });
    const applied = await platform.apply(proposal.id, {
      reviewer: "Owner",
      commit: repo.commit,
      confirm: true,
    });
    assert.ok(applied.worktree);
    assert.equal(
      await fs.readFile(path.join(source, "app.ts"), "utf8"),
      "export const ready=true;\n",
    );
  }));
test("architect agent validates retrieved citation identifiers and rejects invented references", async () => {
  const retrieved = {
      id: "KB:r:fixture",
      title: "Data contracts",
      file: "app.ts",
      line: 1,
      text: "Use parameter contracts",
      trust: "local",
    },
    base = {
      role: "architect",
      repo: { name: "Fixture", commit: "c", dependencies: [] },
      results: [],
      task: "Review migration architecture",
      retrieval: [retrieved],
      policy: { allowMetadata: true },
    };
  const transport = async () => ({
    text: JSON.stringify({
      summary: "Review contracts",
      claims: [
        {
          text: "Contract source supplied",
          evidenceIds: [retrieved.id],
          confidence: "confirmed-declaration",
        },
      ],
      risks: [],
      changes: [],
    }),
  });
  assert.ok((await runAgent(base, transport)).result.claims.length);
  await assert.rejects(
    runAgent({ ...base, retrieval: [] }, transport),
    /unknown evidence/,
  );
});
test("browser plans require explicit origins and interaction approval without arbitrary evaluation", () => {
  assert.throws(
    () =>
      browser.validatePlan({
        url: "http://127.0.0.1:3000",
        allowedOrigins: ["https://example.com"],
      }),
    /allowlist/,
  );
  assert.throws(
    () =>
      browser.validatePlan({
        url: "http://127.0.0.1:3000",
        allowedOrigins: ["http://127.0.0.1:3000"],
        steps: [{ action: "click", selector: "button" }],
      }),
    /Approve/,
  );
  assert.throws(
    () =>
      browser.validatePlan({
        url: "file:///etc/passwd",
        allowedOrigins: ["file:///"],
      }),
    /HTTP/,
  );
  assert.throws(() =>
    browser.validatePlan({
      url: "https://example.com",
      allowedOrigins: ["https://example.com"],
      steps: [{ action: "evaluate", text: "bad" }],
    }),
  );
});
test("missing browser returns Untested rather than a pass", async () => {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "traverse-browser-missing-"),
  );
  try {
    const result = await browser.runBrowser(
      {
        url: "http://127.0.0.1:3000",
        allowedOrigins: ["http://127.0.0.1:3000"],
      },
      root,
      null,
      {
        launch: async () => {
          throw Error("Fixture browser not installed");
        },
      },
    );
    assert.equal(result.status, "Untested");
    assert.equal(result.runs.length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
test("retention removes old research text from both source records and retrieval chunks", () =>
  workspace(async (platform, repo) => {
    platform.store.state.research.push({
      id: "old",
      repoId: repo.id,
      commit: repo.commit,
      title: "Old research",
      text: "retired-evidence-token",
      source: "mcp",
      checkedAt: "2000-01-01",
    });
    await platform.indexKnowledge(repo.id, {});
    assert.ok(
      platform.store.state.knowledge[repo.id].chunks.some((c) =>
        c.text.includes("retired-evidence-token"),
      ),
    );
    platform.store.prune(30);
    assert.equal(platform.store.state.research.length, 0);
    assert.ok(
      !platform.store.state.knowledge[repo.id].chunks.some((c) =>
        c.text.includes("retired-evidence-token"),
      ),
    );
    assert.ok(
      platform.store.state.knowledge[repo.id].chunks.some(
        (c) => c.source === "repository",
      ),
    );
  }));
test("browser artifact export only resolves recorded image/trace paths", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "traverse-artifact-"));
  try {
    await fs.mkdir(path.join(root, "run"));
    await fs.writeFile(path.join(root, "run", "375x1000.png"), "fixture");
    const record = { id: "run", runs: [{ screenshot: "375x1000.png" }] };
    assert.equal(
      (await browser.artifactInfo(root, record, "375x1000.png")).file,
      "375x1000.png",
    );
    await assert.rejects(
      browser.artifactInfo(root, record, "../../secret"),
      /Unknown/,
    );
    await assert.rejects(
      browser.artifactInfo(root, record, "375x1000.zip"),
      /Unknown/,
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});


test('all ten adapter configurations complete HTTP discovery/calls against a controlled contract fixture',async()=>{
 const fixture=await researchFixture();const secret='fixture-mcp-secret-123';
 try{for(const provider of mcp.CATALOG){const auth=provider.id==='brightdata'?'query-token':provider.id==='exa'?'x-api-key':'bearer';const config={provider:provider.id,endpoint:fixture.endpoint,transport:'http',auth,enabled:true};const discovery=await mcp.discover(config,secret);assert.equal(discovery.tools.length,2);const result=await mcp.call(config,secret,{tool:'microsoft_docs_search',args:{query:'contract fixture'},approved:true});assert.ok(!result.text.includes(secret));const call=fixture.calls.filter(c=>c.method==='tools/call').at(-1);if(auth==='bearer')assert.equal(call.headers.authorization,'Bearer '+secret);else if(auth==='x-api-key')assert.equal(call.headers['x-api-key'],secret);else assert.equal(new URL(call.url,fixture.endpoint).searchParams.get('token'),secret);}}
 finally{await fixture.close();}
});
