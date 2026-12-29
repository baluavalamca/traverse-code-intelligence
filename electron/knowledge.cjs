const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const OpenAI = require("openai");
const { safePath, sensitive } = require("./snapshots.cjs");
const { redact } = require("./redact.cjs");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const STOP = new Set(
  "the a an and or to of in is are for with this that from as by be on at it not can use using".split(
    " ",
  ),
);
function terms(text) {
  return (
    String(text)
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[\p{L}\p{N}_]{2,64}/gu) || []
  )
    .filter((w) => !STOP.has(w))
    .slice(0, 1500);
}
function safeURL(value) {
  try {
    const u = new URL(value);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
      return null;
    for (const key of [...u.searchParams.keys()])
      if (/token|secret|key|auth/i.test(key)) u.searchParams.delete(key);
    return u.href;
  } catch {
    return null;
  }
}
function sourceTrust(url) {
  try {
    const host = new URL(url).hostname;
    return [
      "learn.microsoft.com",
      "react.dev",
      "www.typescriptlang.org",
      "playwright.dev",
      "modelcontextprotocol.io",
      "www.postgresql.org",
      "docs.sqlfluff.com",
      "www.electronjs.org",
      "developers.openai.com",
    ].includes(host)
      ? "official"
      : "external";
  } catch {
    return "local";
  }
}
function documentsToChunks(documents, repo) {
  const chunks = [],
    seen = new Set();
  let omitted = 0;
  for (const doc of documents) {
    const text = redact(String(doc.text)).replace(/\u0000/g, "");
    for (let start = 0; start < text.length; start += 1680) {
      if (chunks.length >= 1000) {
        omitted++;
        break;
      }
      const part = text.slice(start, start + 1800),
        fingerprint = hash(part);
      const provenanceKey = hash(
        JSON.stringify([
          doc.file || doc.id || doc.url || doc.title,
          doc.line || 1,
          start,
          fingerprint,
        ]),
      );
      if (seen.has(provenanceKey)) continue;
      seen.add(provenanceKey);
      const line =
        (doc.line || 1) + text.slice(0, start).split("\n").length - 1;
      chunks.push({
        id: "KB:" + repo.id + ":" + provenanceKey.slice(0, 18),
        repoId: repo.id,
        commit: repo.commit,
        text: part,
        title: doc.title,
        file: doc.file || null,
        line,
        url: safeURL(doc.url) || null,
        source: doc.source || "repository",
        trust:
          doc.trust || (doc.source === "repository" ? "local" : "external"),
        sourceId: doc.id || doc.file || doc.title,
        sensitivity: doc.sensitivity || "metadata",
        capturedAt: doc.capturedAt || new Date().toISOString(),
        fingerprint,
      });
    }
  }
  return { chunks, omitted };
}
async function buildIndex(
  root,
  repo,
  research = [],
  { includeSource = false } = {},
) {
  const documents = [],
    gaps = [];
  const add = (title, text, file, line = 1) =>
    documents.push({
      title,
      text,
      file,
      line,
      source: "repository",
      trust: "local",
    });
  add(
    "Repository inventory",
    JSON.stringify({
      name: repo.name,
      commit: repo.commit,
      dependencies: repo.dependencies,
      features: repo.features?.map((f) => ({ name: f.name, paths: f.paths })),
      gaps: repo.gaps,
    }),
  );
  for (const finding of repo.standards?.findings || [])
    add(
      finding.rule + " " + finding.subject,
      finding.message + "\n" + finding.remediation,
      finding.file,
      finding.line,
    );
  for (const o of repo.standards?.sql?.objects || [])
    add(
      "Database " + o.kind + " " + o.name,
      `${o.kind} ${o.name}; ${o.confidence}; ${o.source}`,
      o.file,
      o.line,
    );
  for (const q of repo.standards?.sql?.queries || [])
    add(
      "Query " + q.operation,
      `${q.operation}; referenced names: ${q.tables.join(", ")}; ${q.validation}; dynamic=${q.dynamic}; parameterMarker=${q.parameterized}`,
      q.file,
      q.line,
    );
  for (const o of repo.standards?.design?.observations || [])
    add(o.kind, o.note, o.file, o.line);
  let bytes = 0,
    read = 0;
  if (includeSource)
    for (const file of [
      ...new Set((repo.features || []).flatMap((f) => f.paths)),
    ]) {
      if (read >= 120 || bytes >= 1500000) {
        gaps.push(
          "Source index budget reached (120 files / 1.5 MB); remaining files omitted",
        );
        break;
      }
      try {
        safePath(file);
        if (sensitive(file)) continue;
        const full = path.resolve(root, file),
          real = await fs.realpath(full),
          base = await fs.realpath(root);
        if (
          !real.startsWith(base + path.sep) ||
          (await fs.lstat(full)).isSymbolicLink()
        )
          throw Error("Nonregular source");
        const stat = await fs.stat(full);
        if (!stat.isFile() || stat.size > 100000) {
          gaps.push(`Source index omitted ${file}: file limit`);
          continue;
        }
        const text = await fs.readFile(full, "utf8");
        bytes += stat.size;
        read++;
        documents.push({
          title: "Source " + file,
          text,
          file,
          line: 1,
          source: "repository",
          trust: "local",
          sensitivity: "source",
        });
      } catch {
        gaps.push("Source index could not read " + file);
      }
    }
  for (const record of research.filter(
    (r) => r.repoId === repo.id && r.commit === repo.commit,
  ))
    documents.push({
      id: record.id,
      title: record.title || record.tool || "Research evidence",
      text: record.text,
      url: record.url,
      source: record.source || "mcp",
      trust: record.trust || "external",
      capturedAt: record.checkedAt,
    });
  const result = documentsToChunks(documents, repo);
  if (result.omitted)
    gaps.push("1,000-chunk budget reached; documents omitted");
  return {
    repoId: repo.id,
    commit: repo.commit,
    standardsFingerprint: repo.standards?.fingerprint || null,
    indexedAt: new Date().toISOString(),
    includeSource,
    chunks: result.chunks,
    gaps,
    sourceFiles: read,
    bytes,
    embedding: null,
    algorithm: "BM25 local lexical retrieval",
  };
}
function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    x += a[i] * a[i];
    y += b[i] * b[i];
  }
  return x && y ? dot / Math.sqrt(x * y) : 0;
}
function retrieve(
  index,
  query,
  {
    limit = 6,
    queryVector = null,
    model = null,
    includeStale = false,
    maxAgeDays = 30,
    allowedSourceFiles = null,
  } = {},
) {
  if (typeof query !== "string" || query.length < 2 || query.length > 1500)
    throw Error("Search query must be 2–1,500 characters");
  const words = [...new Set(terms(query))].slice(0, 40),
    now = Date.now(),
    pool = index.chunks.filter(
      (c) =>
        (includeStale ||
          c.source === "repository" ||
          now - Date.parse(c.capturedAt) <= maxAgeDays * 86400000) &&
        (allowedSourceFiles === null ||
          c.sensitivity !== "source" ||
          allowedSourceFiles.includes(c.file)),
    );
  const tokenized = pool.map((c) =>
      terms(c.title + " " + (c.file || "") + " " + c.text),
    ),
    avg =
      tokenized.reduce((n, t) => n + t.length, 0) / Math.max(1, pool.length),
    df = new Map(
      words.map((w) => [w, tokenized.filter((t) => t.includes(w)).length]),
    );
  const lexical = pool
    .map((chunk, i) => {
      const tokens = tokenized[i];
      let score = 0;
      for (const word of words) {
        const frequency = tokens.filter((t) => t === word).length;
        if (frequency) {
          const idf = Math.log(
            1 +
              (pool.length - (df.get(word) || 0) + 0.5) /
                ((df.get(word) || 0) + 0.5),
          );
          score +=
            (idf * frequency * 2.2) /
            (frequency + 1.2 * (0.25 + (0.75 * tokens.length) / (avg || 1)));
        }
      }
      return { chunk, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  const semantic =
    queryVector && index.embedding?.model === model
      ? pool
          .filter((c) => c.vector && c.vectorModel === model)
          .map((chunk) => ({ chunk, score: cosine(queryVector, chunk.vector) }))
          .filter((r) => r.score > 0.15)
          .sort((a, b) => b.score - a.score)
      : [];
  const combined = new Map();
  for (const ranking of [lexical, semantic])
    ranking.forEach((r, i) => {
      const prior = combined.get(r.chunk.id) || { chunk: r.chunk, score: 0 };
      prior.score += 1 / (60 + i + 1);
      combined.set(r.chunk.id, prior);
    });
  const ranked = [...combined.values()]
    .map((r) => ({
      ...r,
      score: r.score * (r.chunk.trust === "official" ? 1.08 : 1),
    }))
    .sort((a, b) => b.score - a.score);
  let budget = 0;
  const results = [];
  for (const row of ranked) {
    if (
      results.length >= Math.max(1, Math.min(12, limit)) ||
      budget + row.chunk.text.length > 12000
    )
      break;
    budget += row.chunk.text.length;
    const { vector, ...chunk } = row.chunk;
    results.push({
      ...chunk,
      score: Number(row.score.toFixed(6)),
      stale:
        chunk.source !== "repository" &&
        now - Date.parse(chunk.capturedAt) > maxAgeDays * 86400000,
    });
  }
  return {
    id: randomUUID(),
    query,
    algorithm: semantic.length
      ? "BM25 + semantic / reciprocal-rank fusion"
      : "BM25 local lexical retrieval",
    results,
    characters: budget,
    availableChunks: pool.length,
    totalChunks: index.chunks.length,
    omittedStale: index.chunks.length - pool.length,
    warning: results.length
      ? null
      : "No supported matching evidence. Refine the question or collect/index more sources.",
  };
}
async function embedTexts(texts, model, credential, signal, transport) {
  if (!/^text-embedding-3-(?:small|large)$/.test(model))
    throw Error("Use a supported text-embedding-3-small/large model");
  if (!texts.length || texts.length > 32 || texts.some((t) => t.length > 2000))
    throw Error("Embedding batch exceeds the 32 × 2,000-character budget");
  const response = transport
    ? await transport(texts, model)
    : await new OpenAI({
        apiKey: credential,
        maxRetries: 1,
        timeout: 45000,
      }).embeddings.create(
        { model, input: texts, encoding_format: "float", dimensions: 256 },
        { signal },
      );
  const rows = [...(response.data || [])].sort((a, b) => a.index - b.index);
  if (
    rows.length !== texts.length ||
    rows.some(
      (r) =>
        r.embedding.length !== 256 ||
        r.embedding.some((v) => !Number.isFinite(v)),
    )
  )
    throw Error("Embedding response shape is invalid");
  return { vectors: rows.map((r) => r.embedding), usage: response.usage || {} };
}
async function embedIndex(
  index,
  { model = "text-embedding-3-small", allowShare = false, allowSource = false },
  credential,
  signal,
  transport,
) {
  if (allowShare !== true)
    throw Error("Approve sending indexed text to the embedding provider");
  const selected = index.chunks
    .filter(
      (c) =>
        (allowSource || c.sensitivity !== "source") &&
        (!c.vector || c.vectorModel !== model),
    )
    .slice(0, 32);
  if (!selected.length) return { embedded: 0, remaining: 0, usage: {} };
  const response = await embedTexts(
    selected.map((c) => c.text),
    model,
    credential,
    signal,
    transport,
  );
  selected.forEach((chunk, i) => {
    chunk.vector = response.vectors[i];
    chunk.vectorModel = model;
  });
  index.embedding = {
    model,
    dimensions: 256,
    embedded: index.chunks.filter((c) => c.vectorModel === model).length,
    time: new Date().toISOString(),
  };
  return {
    embedded: selected.length,
    remaining: index.chunks.filter(
      (c) =>
        (allowSource || c.sensitivity !== "source") && c.vectorModel !== model,
    ).length,
    usage: response.usage,
  };
}
module.exports = {
  buildIndex,
  retrieve,
  embedIndex,
  embedTexts,
  cosine,
  terms,
  safeURL,
  sourceTrust,
  documentsToChunks,
};
