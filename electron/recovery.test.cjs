const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Store } = require("./store.cjs");
const { Platform } = require("./platform.cjs");
const codec = {
  encode: async (s) => Buffer.from(s),
  decode: async (b) => b.toString(),
};
async function fixture(action) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "traverse-recovery-"));
  try {
    await action(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test("async persistence orders concurrent commits and retains a durable checkpoint", () =>
  fixture(async (root) => {
    const store = await Store.open(root, codec);
    for (let i = 0; i < 30; i++) store.event("fixture", "workspace", { i });
    await store.flush();
    const restored = await Store.open(root, codec);
    assert.equal(restored.state.events.length, 30);
    assert.equal(restored.health().checkpoint, true);
    assert.equal(
      (await fs.readdir(root)).filter((n) => n.endsWith(".tmp")).length,
      0,
    );
  }));

test("corruption recovers last checkpoint and preserves original bytes", () =>
  fixture(async (root) => {
    let store = await Store.open(root, codec);
    store.event("one", "workspace");
    await store.flush();
    store.event("two", "workspace");
    await store.flush();
    await fs.writeFile(store.file, "damaged");
    store = await Store.open(root, codec);
    assert.equal(store.recovery.status, "Recovered checkpoint");
    assert.equal(store.state.events.length, 1);
    const preserved = (await fs.readdir(root)).find((n) =>
      n.includes(".corrupt-"),
    );
    assert.equal(
      await fs.readFile(path.join(root, preserved), "utf8"),
      "damaged",
    );
  }));

test("unrecoverable or future-version metadata is never overwritten", () =>
  fixture(async (root) => {
    const file = path.join(root, "workspace.enc");
    await fs.writeFile(file, "damaged");
    await assert.rejects(Store.open(root, codec), /preserved/);
    assert.equal(await fs.readFile(file, "utf8"), "damaged");
    await fs.writeFile(file, JSON.stringify({ version: 99 }));
    await assert.rejects(Store.open(root, codec), /Unsupported/);
    assert.equal(JSON.parse(await fs.readFile(file, "utf8")).version, 99);
  }));

test("persistence failure is surfaced before reporting successful flush", () =>
  fixture(async (root) => {
    const store = await Store.open(root, codec);
    store.codec.encode = async () => {
      throw Error("fixture disk failure");
    };
    store.event("one", "workspace");
    await assert.rejects(store.flush(), /persistence failed/);
    assert.equal(store.health().persistence, "Failed");
  }));

test("restart marks worker and migration operations interrupted and clears signoff", () =>
  fixture(async (root) => {
    const store = await Store.open(root, codec);
    store.state.batches.push({ jobs: [{ state: "Running" }] });
    store.state.migrations.m = {
      operation: { type: "verify" },
      signoff: { owner: "old" },
    };
    store.commit();
    await store.flush();
    const restored = await Store.open(root, codec);
    assert.equal(restored.state.batches[0].jobs[0].state, "Interrupted");
    assert.equal(
      restored.state.migrations.m.interruptedOperation.status,
      "Interrupted",
    );
    assert.equal(restored.state.migrations.m.signoff, null);
  }));

test("same migration operations are serialized by rejection and lock releases on failure", () =>
  fixture(async (root) => {
    const store = await Store.open(root, codec);
    const platform = new Platform(root, codec, () => {}, store);
    store.state.migrations.m = {};
    let finish;
    const first = platform.migrationOperation(
      "m",
      "fixture",
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    while (!finish) await new Promise((resolve) => setImmediate(resolve));
    await assert.rejects(
      platform.migrationOperation("m", "duplicate", async () => {}),
      /already running/,
    );
    finish("done");
    assert.equal(await first, "done");
    await assert.rejects(
      platform.migrationOperation("m", "failure", async () => {
        throw Error("fixture");
      }),
      /fixture/,
    );
    assert.equal(store.state.migrations.m.operation, undefined);
    assert.equal(platform.migrationLocks.size, 0);
  }));

test("session-only replacement and credential removal do not revive a persisted token", () =>
  fixture(async (root) => {
    const store = await Store.open(root, codec);
    const platform = new Platform(root, codec, () => {}, store);
    platform.setCredential({
      provider: "github",
      value: "fixture-first",
      persist: true,
    });
    await store.flush();
    assert.equal(store.state.vault.github, "fixture-first");
    platform.setCredential({
      provider: "github",
      value: "fixture-session",
      persist: false,
    });
    await store.flush();
    assert.equal(store.state.vault.github, undefined);
    assert.equal(platform.credential("github"), "fixture-session");
    platform.setCredential({ provider: "github", value: "", persist: false });
    await store.flush();
    assert.equal(platform.credential("github"), null);
    const restored = await Store.open(root, codec);
    assert.equal(restored.state.vault.github, undefined);
    assert.ok(!JSON.stringify(platform.hydrate()).includes("fixture-first"));
  }));
