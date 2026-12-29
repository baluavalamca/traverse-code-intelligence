const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { scanRepository } = require("../electron/standards.cjs");
const { Store } = require("../electron/store.cjs");

async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "traverse-scale-"));
  try {
    const source = path.join(root, "source");
    await fs.mkdir(source);
    for (let feature = 0; feature < 50; feature++) {
      const directory = path.join(
        source,
        "src",
        "features",
        "feature" + feature,
      );
      await fs.mkdir(directory, { recursive: true });
      for (let file = 0; file < 30; file++)
        await fs.writeFile(
          path.join(directory, "module" + file + ".ts"),
          `export class Service${file} { calculate(input: number): number { return input * 2; } }\n`,
        );
    }
    const durations = [];
    let files;
    for (let repeat = 0; repeat < 3; repeat++) {
      const start = performance.now();
      const audit = await scanRepository(source);
      durations.push(Math.round(performance.now() - start));
      files = audit.coverage.scannedFiles;
      assert.equal(audit.coverage.complete, true);
      assert.equal(files, 1500);
    }
    const codec = {
      encode: async (s) => Buffer.from(s),
      decode: async (b) => b.toString(),
    };
    const stateRoot = path.join(root, "state");
    let store = await Store.open(stateRoot, codec);
    const start = performance.now();
    for (let i = 0; i < 100; i++) store.event("reliability", "fixture", { i });
    await store.flush();
    const persistenceMs = Math.round(performance.now() - start);
    store = await Store.open(stateRoot, codec);
    assert.equal(store.state.events.length, 100);
    const rssMB = Math.round(process.memoryUsage().rss / 1048576);
    assert.ok(
      Math.max(...durations) < 30000,
      "1500-file scan must finish in 30 seconds",
    );
    assert.ok(
      persistenceMs < 15000,
      "100 durable events must finish in 15 seconds",
    );
    assert.ok(rssMB < 1024, "RSS must remain below 1 GB");
    const evidence = {
      version: require("../package.json").version,
      time: new Date().toISOString(),
      status: "Pass",
      fixture: { files, features: 50, scanRepeats: 3, durableEvents: 100 },
      scanMs: durations,
      persistenceMs,
      rssMB,
      platform: process.platform,
      node: process.version,
      limitations:
        "Synthetic bounded repository; not a customer workload, soak test, percentile benchmark or production capacity proof.",
    };
    await fs.mkdir(path.join(__dirname, "../docs/production/evidence"), {
      recursive: true,
    });
    await fs.writeFile(
      path.join(__dirname, "../docs/production/evidence/reliability.json"),
      JSON.stringify(evidence, null, 2),
    );
    console.log(JSON.stringify(evidence));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
