// Fail closed: this checks evidence completeness/freshness; it cannot establish reviewer independence.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const required = [
  "independentSecurityReview",
  "representativeMigration",
  "databaseReconciliation",
  "rollbackRestore",
  "representativeLoad",
  "requiredProviderContracts",
];
function gate(evidence, base = root) {
  const problems = [];
  if (evidence.version !== require(path.join(base, "package.json")).version)
    problems.push("Release version mismatch");
  if (evidence.lockSHA256 !== hash(path.join(base, "package-lock.json")))
    problems.push("Dependency lock changed");
  if (evidence.sourceSHA256 !== sourceHash(base))
    problems.push("Application source changed");
  for (const name of required) {
    const record = evidence.gates?.[name];
    if (
      !record ||
      record.status !== "Pass" ||
      typeof record.owner !== "string" ||
      !record.owner.trim()
    ) {
      problems.push(name + ": owner-approved passing evidence required");
      continue;
    }
    const age = Date.now() - Date.parse(record.reviewedAt);
    if (!Number.isFinite(age) || age < 0 || age > 30 * 86400000)
      problems.push(name + ": review must be within 30 days");
    const relative = record.report;
    if (typeof relative !== "string") {
      problems.push(name + ": evidence report required");
      continue;
    }
    const file = path.resolve(base, relative),
      inside = path.relative(base, file);
    if (
      inside.startsWith("..") ||
      path.isAbsolute(inside) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile() ||
      fs.statSync(file).size < 40 ||
      path.relative(fs.realpathSync(base), fs.realpathSync(file)).startsWith('..')
    ) {
      problems.push(name + ": report missing or outside project");
      continue;
    }
    if (record.sha256 !== hash(file))
      problems.push(name + ": report content changed");
  }
  return problems;
}
function sourceHash(base = root) {
  const files = [];
  function walk(dir) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isSymbolicLink()) throw Error('Release sources must not contain symbolic links');
      if (item.isDirectory()) walk(full);
      else if (
        item.isFile() &&
        !item.name.endsWith(".test.cjs") &&
        !["integration.cjs", "smoke.cjs", "research-fixtures.cjs"].includes(
          item.name,
        )
      )
        files.push(full);
    }
  }
  for (const name of ["electron", "src", "scripts", "assets", ".github/workflows"])
    if(fs.existsSync(path.join(base,name))) walk(path.join(base, name));
  for(const name of ['package.json','electron-builder.production.json','vite.config.ts','tsconfig.json','index.html'])
    if(fs.existsSync(path.join(base,name))) files.push(path.join(base,name));
  const digest = createHash("sha256");
  for (const file of files.sort())
    digest
      .update(path.relative(base, file).replaceAll("\\", "/"))
      .update("\0")
      .update(fs.readFileSync(file))
      .update("\0");
  return digest.digest("hex");
}
if (require.main === module) {
  try {
    const evidence = JSON.parse(
      fs.readFileSync(
        process.argv[2] || path.join(root, "release-approvals.json"),
        "utf8",
      ),
    );
    const problems = gate(evidence);
    const audit = JSON.parse(
      execFileSync(
        process.platform === "win32" ? "cmd.exe" : "npm",
        process.platform === "win32"
          ? ["/d", "/s", "/c", "npm audit --json --ignore-scripts"]
          : ["audit", "--json", "--ignore-scripts"],
        { cwd: root, encoding: "utf8" },
      ),
    );
    if (audit.metadata.vulnerabilities.total)
      problems.push("Dependency advisories remain");
    if (problems.length) throw Error(problems.join("\n"));
    console.log(
      "Evidence gate passed. Publisher signature must still be verified on the final executable.",
    );
  } catch (error) {
    console.error("Production release BLOCKED:\n" + error.message);
    process.exitCode = 1;
  }
}
module.exports = { gate, sourceHash, hash, required };
