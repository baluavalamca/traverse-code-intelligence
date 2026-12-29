const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { redact } = require("./redact.cjs");
class Store {
  constructor(root, codec, loaded) {
    this.root = root;
    this.codec = codec;
    this.pending = Promise.resolve();
    this.writeError = null;
    this.recovery = { status: "Healthy" };
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    this.file = path.join(root, "workspace.enc");
    this.state = loaded || {
      version: 1,
      repos: {},
      batches: [],
      plans: {},
      reviews: {},
      documents: [],
      migrations: {},
      events: [],
      settings: { retentionDays: 30 },
    };
    if (!loaded && fs.existsSync(this.file))
      this.state = this.readSync(this.file);
    validateState(this.state);
    this.recover();
  }
  static async open(root, codec) {
    const file = path.join(root, "workspace.enc");
    let state, recovery;
    if (fs.existsSync(file)) {
      try {
        state = validateState(
          JSON.parse(await codec.decode(readBounded(file))),
        );
      } catch (error) {
        if (error.code === "UNSUPPORTED_STATE") throw error;
        const backup = file + ".bak";
        try {
          state = validateState(
            JSON.parse(await codec.decode(readBounded(backup))),
          );
        } catch {
          throw Error(
            "Workspace could not be decoded or validated. Original files were preserved. Restore an offline workspace backup or use the original Windows account.",
          );
        }
        const quarantine = file + ".corrupt-" + Date.now();
        fs.copyFileSync(file, quarantine, fs.constants.COPYFILE_EXCL);
        fs.copyFileSync(backup, file);
        recovery = {
          status: "Recovered checkpoint",
          time: new Date().toISOString(),
          note: "Last durable checkpoint restored; newer changes may be absent. Original damaged file preserved.",
        };
      }
    }
    const store = new Store(
      root,
      { ...codec, async: true },
      state || {
        version: 1,
        repos: {},
        batches: [],
        plans: {},
        reviews: {},
        documents: [],
        migrations: {},
        events: [],
        settings: { retentionDays: 30 },
      },
    );
    if (recovery) store.recovery = recovery;
    await store.flush();
    return store;
  }
  readSync(file) {
    return validateState(JSON.parse(this.codec.decode(readBounded(file))));
  }
  commit() {
    validateState(this.state);
    const text = JSON.stringify(this.state);
    if (Buffer.byteLength(text) > MAX_STATE)
      throw Error(
        "Workspace exceeds the 128 MB state limit; prune evidence before continuing",
      );
    if (!this.codec.async) {
      this.replace(this.codec.encode(text));
      return;
    }
    this.pending = this.pending
      .then(async () => {
        if (this.writeError) throw this.writeError;
        this.replace(await this.codec.encode(text));
      })
      .catch((error) => {
        this.writeError = error;
      });
  }
  replace(bytes) {
    const temporary = this.file + "." + randomUUID() + ".tmp";
    let descriptor;
    try {
      descriptor = fs.openSync(temporary, "wx", 0o600);
      fs.writeFileSync(descriptor, bytes);
      fs.fsyncSync(descriptor);
      fs.closeSync(descriptor);
      descriptor = undefined;
      if (fs.existsSync(this.file)) {
        const backup = this.file + ".bak",
          staging = backup + ".tmp";
        fs.copyFileSync(this.file, staging);
        const fd = fs.openSync(staging, "r+");
        try {
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(staging, backup);
      }
      for (let attempt = 0; ; attempt++) {
        try {
          fs.renameSync(temporary, this.file);
          break;
        } catch (error) {
          if (
            !["EPERM", "EACCES", "EBUSY"].includes(error.code) ||
            attempt >= 15
          )
            throw error;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
        }
      }
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  async flush() {
    await this.pending;
    if (this.writeError)
      throw Error(
        "Workspace persistence failed; stop changes and check available disk space and permissions. " +
          this.writeError.message,
      );
  }
  health() {
    return {
      schemaVersion: this.state.version,
      recovery: this.recovery,
      persistence: this.writeError ? "Failed" : "Healthy",
      checkpoint: fs.existsSync(this.file + ".bak"),
      stateBytes: fs.existsSync(this.file) ? fs.statSync(this.file).size : 0,
    };
  }
  event(type, subject, detail = {}) {
    const e = {
      id: randomUUID(),
      time: new Date().toISOString(),
      type,
      subject,
      detail: JSON.parse(JSON.stringify(detail), (_key, value) =>
        typeof value === "string" ? redact(value) : value,
      ),
    };
    this.state.events.push(e);
    if (this.state.events.length > 10000)
      this.state.events.splice(0, this.state.events.length - 10000);
    this.commit();
    return e;
  }
  recover() {
    for (const operation of Object.values(this.state.migrations))
      if (operation.operation) {
        operation.interruptedOperation = {
          ...operation.operation,
          status: "Interrupted",
          note: "Inspect isolated workspace before retry; source repository was not changed.",
        };
        delete operation.operation;
        operation.signoff = null;
      }
    for (const batch of this.state.batches)
      for (const job of batch.jobs || [])
        if (["Queued", "Running"].includes(job.state)) {
          job.state = "Interrupted";
          job.error = "Application stopped; resume or retry from the snapshot.";
        }
    this.commit();
  }
  putRepo(root, repo) {
    this.state.repos[repo.id] = { root, repo };
    this.event("repository.analyzed", repo.id, {
      name: repo.name,
      commit: repo.commit,
      files: repo.totalFiles,
    });
  }
  getRepo(id) {
    const item = this.state.repos[id];
    if (!item) throw Error("Repository is not in this workspace");
    return item;
  }
  batch(repoId, jobs, batchId) {
    let item = this.state.batches.find((b) => b.id === batchId);
    if (!item) {
      item = { id: batchId, repoId, time: new Date().toISOString(), jobs: [] };
      this.state.batches.push(item);
    }
    item.jobs = jobs;
    this.commit();
  }
  hydrate() {
    return {
      repos: Object.values(this.state.repos).map((r) => r.repo),
      batches: this.state.batches,
      plans: this.state.plans,
      reviews: this.state.reviews,
      documents: this.state.documents,
      migrations: Object.values(this.state.migrations),
      events: this.state.events,
      settings: this.state.settings,
      sources: this.state.sources || {},
    };
  }
  prune(days) {
    if (!Number.isInteger(days) || days < 1 || days > 3650)
      throw Error("Retention must be 1–3650 days");
    this.state.settings.retentionDays = days;
    const cutoff = Date.now() - days * 86400000;
    this.state.events = this.state.events.filter(
      (e) => Date.parse(e.time) >= cutoff,
    );
    this.state.documents = this.state.documents.filter(
      (d) => Date.parse(d.time) >= cutoff,
    );
    this.state.batches = this.state.batches.filter(
      (b) => Date.parse(b.time) >= cutoff,
    );
    if (this.state.research)
      this.state.research = this.state.research.filter(
        (r) => Date.parse(r.checkedAt) >= cutoff,
      );
    if (this.state.browserRuns)
      this.state.browserRuns = this.state.browserRuns.filter(
        (r) => Date.parse(r.time) >= cutoff,
      );
    for (const index of Object.values(this.state.knowledge || {})) {
      index.chunks = index.chunks.filter(
        (c) => c.source === "repository" || Date.parse(c.capturedAt) >= cutoff,
      );
      if (index.embedding)
        index.embedding.embedded = index.chunks.filter(
          (c) => c.vectorModel === index.embedding.model,
        ).length;
    }
    this.event("retention.applied", "workspace", { days });
  }
}
const MAX_STATE = 128 * 1024 * 1024;
function readBounded(file) {
  if (fs.statSync(file).size > MAX_STATE)
    throw Error("Workspace file exceeds size limit");
  return fs.readFileSync(file);
}
function validateState(state) {
  if (!state || typeof state !== "object" || state.version !== 1) {
    const error = Error(
      "Unsupported workspace schema; preserve files and use a compatible application version",
    );
    error.code = "UNSUPPORTED_STATE";
    throw error;
  }
  for (const key of ["repos", "plans", "reviews", "migrations", "settings"])
    if (
      !state[key] ||
      typeof state[key] !== "object" ||
      Array.isArray(state[key])
    )
      throw Error("Invalid workspace " + key);
  for (const key of ["batches", "documents", "events"])
    if (!Array.isArray(state[key])) throw Error("Invalid workspace " + key);
  for (const key of [
    "browserRuns",
    "research",
    "architectures",
    "performanceComparisons",
  ])
    if (state[key] !== undefined && !Array.isArray(state[key]))
      throw Error("Invalid workspace " + key);
  return state;
}
module.exports = { Store, validateState };
