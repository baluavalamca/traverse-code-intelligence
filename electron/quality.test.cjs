const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const { scanRepository, compareScans } = require("./standards.cjs"),
  { comparePerformance } = require("./performance-evidence.cjs"),
  { Platform } = require("./platform.cjs");
async function fixture(files, fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "traverse-quality-"));
  try {
    for (const [file, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), text);
    }
    return await fn(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
test("security candidates include Electron isolation and disabled TLS without exposing values", () =>
  fixture(
    {
      "main.ts":
        "import {BrowserWindow} from 'electron';\nnew BrowserWindow({webPreferences:{nodeIntegration:true,contextIsolation:false,sandbox:false}});\nconst options={rejectUnauthorized:false};\n",
    },
    async (root) => {
      const r = await scanRepository(root);
      assert.equal(
        r.findings.filter((f) => f.rule === "security-electron-isolation")
          .length,
        3,
      );
      assert.ok(r.findings.some((f) => f.rule === "security-tls-verification"));
      assert.equal(r.quality.security.errors, 4);
      assert.ok(
        r.quality.security.assurance.some((c) => c.status === "Unassessed"),
      );
    },
  ));
test("comments, constant HTML and unrelated sandbox options do not become isolation findings", () =>
  fixture(
    {
      "app.ts":
        "// nodeIntegration:true; rejectUnauthorized:false\nconst unrelated={sandbox:false};\nelement.innerHTML='<b>constant</b>';\nconst text='contextIsolation:false';\n",
    },
    async (root) => {
      const r = await scanRepository(root);
      assert.ok(!r.findings.some((f) => f.rule.startsWith("security-")));
    },
  ));
test("HTML, shell, sensitive logs and request-controlled URL sinks are contextual candidates", () =>
  fixture(
    {
      "app.ts":
        "import {exec} from 'node:child_process';\nelement.innerHTML=content;\nexec(command);\nconsole.log(req.headers.authorization);\nfetch(req.query.url);\nconst corsOptions={origin:'*',credentials:true};\n",
    },
    async (root) => {
      const r = await scanRepository(root);
      for (const rule of [
        "security-html-sink",
        "security-shell-command",
        "security-sensitive-log",
        "security-dynamic-url",
        "security-cors-credentials",
      ])
        assert.ok(
          r.findings.some((f) => f.rule === rule),
          rule,
        );
    },
  ));
test("performance hotspots are candidates rather than fabricated timings or guaranteed optimizations", () =>
  fixture(
    {
      "app.ts":
        "import * as fs from 'node:fs';\nfs.readFileSync(file);\nfor(const url of urls){await fetch(url);}\nawait Promise.all(items.map(async item=>work(item)));\n",
    },
    async (root) => {
      const r = await scanRepository(root);
      for (const rule of [
        "performance-sync-io",
        "performance-network-in-loop",
        "performance-unbounded-concurrency",
      ])
        assert.ok(
          r.findings.some((f) => f.rule === rule),
          rule,
        );
      assert.ok(r.quality.performance.coverage.includes("no speedup"));
      assert.ok(!("latencyMs" in r.quality.performance));
    },
  ));
test("migration standards comparison blocks new explicit security errors", () =>
  fixture({ "app.ts": "export const ready=true;\n" }, async (root) => {
    const before = await scanRepository(root),
      after = await scanRepository(root, {
        policy: before.policy,
        overrides: { "app.ts": "const agent={rejectUnauthorized:false};\n" },
      });
    assert.equal(compareScans(before, after, ["app.ts"]).allowed, false);
    assert.ok(
      after.externalChecks.some(
        (c) => c.type === "security" && c.status === "Untested",
      ),
    );
  }));
test("team performance budgets and measured-comparison requirement are inherited", () =>
  fixture(
    {
      ".traverse/standards.json":
        '{"version":1,"performance":{"maxDomContentLoadedMs":1200,"requireMeasuredComparison":true}}',
      "app.ts": "export const ready=true;\n",
    },
    async (root) => {
      const r = await scanRepository(root);
      assert.equal(r.policy.performance.maxDomContentLoadedMs, 1200);
      assert.equal(r.policy.performance.requireMeasuredComparison, true);
    },
  ));
function run(id, dcl = 100) {
  return {
    id,
    repoId: "r",
    browser: "msedge",
    planFingerprint: "same-plan",
    status: "Pass",
    runs: [
      {
        viewport: { width: 375, height: 1000 },
        status: "Pass",
        blockedOrigins: [],
        performance: {
          domContentLoadedMs: dcl,
          transferKB: 100,
          requestCount: 5,
          scriptedStepMaxMs: 100,
          unresolvedTransferResources: 0,
        },
      },
    ],
  };
}
test("performance comparison evaluates absolute budgets and percentage regressions", () => {
  assert.equal(comparePerformance(run("b"), run("t", 105)).status, "Pass");
  const r = comparePerformance(run("b"), run("t", 115));
  assert.equal(r.status, "Fail");
  assert.equal(
    r.rows.find((r) => r.metric === "domContentLoadedMs").deltaPercent,
    15,
  );
  assert.equal(
    comparePerformance(run("b"), run("t"), { maxDomContentLoadedMs: 50 })
      .status,
    "Fail",
  );
});
test("mismatched, incomplete or legacy performance evidence never silently passes", () => {
  const legacy = run("legacy");
  delete legacy.runs[0].performance;
  assert.equal(comparePerformance(legacy, run("t")).status, "Untested");
  assert.equal(
    comparePerformance(run("b"), { ...run("t"), planFingerprint: "different" })
      .status,
    "Untested",
  );
  const opaque = run("t");
  opaque.runs[0].performance.unresolvedTransferResources = 1;
  assert.equal(comparePerformance(run("b"), opaque).status, "Untested");
  assert.throws(() => comparePerformance(run("same"), run("same")), /distinct/);
});
test("migration sign-off requires current measured evidence when policy says so and cannot waive known regression", () =>
  fixture(
    {
      ".traverse/standards.json":
        '{"version":1,"performance":{"requireMeasuredComparison":true}}',
      "app.ts": "export const ready=true;\n",
    },
    async (root) => {
      const state = await fs.mkdtemp(
        path.join(os.tmpdir(), "traverse-quality-state-"),
      );
      try {
        const p = new Platform(
            state,
            { encode: (s) => Buffer.from(s), decode: (b) => b.toString() },
            () => {},
          ),
          repo = {
            id: "r",
            name: "Fixture",
            commit: "fixture",
            dependencies: [],
            features: [],
            standards: await scanRepository(root),
          };
        p.store.putRepo(root, repo);
        const proposal = await p.propose(repo.id, {
            changes: [
              {
                file: "app.ts",
                content: "export const ready=false;\n",
                reason: "fixture",
              },
            ],
          }),
          applied = await p.apply(proposal.id, {
            reviewer: "Owner",
            commit: repo.commit,
            confirm: true,
          }),
          approval = {
            owner: "Owner",
            rollbackRehearsed: true,
            exceptions:
              "Explicit fixture exceptions for unverified external categories",
          };
        await assert.rejects(
          p.signoff(proposal.id, approval),
          /requires current measured/,
        );
        const evidence = {
          migrationId: proposal.id,
          baselineFingerprint: applied.standards.baseline.fingerprint,
          targetFingerprint: applied.standards.target.fingerprint,
          status: "Fail",
        };
        p.store.state.performanceComparisons.push(evidence);
        await assert.rejects(p.signoff(proposal.id, approval), /regression/);
        p.store.state.performanceComparisons.push({
          ...evidence,
          status: "Pass",
        });
        const signed = await p.signoff(proposal.id, approval);
        assert.ok(signed.signoff.unverified.includes("security"));
        await fs.writeFile(
          path.join(applied.worktree, "app.ts"),
          "export const ready=1;\n",
        );
        await assert.rejects(
          p.signoff(proposal.id, approval),
          /requires current measured/,
        );
      } finally {
        await fs.rm(state, { recursive: true, force: true });
      }
    },
  ));
