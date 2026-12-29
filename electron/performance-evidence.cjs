const { PERFORMANCE_DEFAULTS } = require("./quality-audit.cjs");
const METRICS = [
  ["domContentLoadedMs", "maxDomContentLoadedMs", "DOMContentLoaded ms"],
  ["transferKB", "maxTransferKB", "Observed transfer KB"],
  ["requestCount", "maxRequests", "Observed requests"],
  ["scriptedStepMaxMs", "maxStepMs", "Scripted step max ms"],
];
function comparePerformance(baseline, target, input = {}) {
  const budgets = { ...PERFORMANCE_DEFAULTS, ...input },
    reasons = [],
    rows = [];
  if (!baseline || !target)
    return {
      status: "Untested",
      reasons: ["Select baseline and target browser evidence."],
      rows,
      budgets,
    };
  if (baseline.repoId !== target.repoId)
    throw Error("Performance evidence must belong to the same repository");
  if (baseline.id === target.id)
    throw Error("Use distinct baseline and target runs");
  if (
    !baseline.planFingerprint ||
    baseline.planFingerprint !== target.planFingerprint ||
    baseline.browser !== target.browser
  )
    reasons.push("Browser, viewport plan and scripted actions must match.");
  const key = (r) => r.viewport.width + "x" + r.viewport.height;
  if (
    baseline.runs.length !== target.runs.length ||
    baseline.runs.some((b) => !target.runs.some((t) => key(t) === key(b)))
  )
    reasons.push("Viewport sets differ.");
  if (!baseline.runs.length || !target.runs.length)
    reasons.push("Browser results are unavailable.");
  for (const current of target.runs) {
    const previous = baseline.runs.find((r) => key(r) === key(current));
    if (!previous) continue;
    if (!previous.performance || !current.performance) {
      reasons.push(
        "Timing evidence is missing; older runs need remeasurement.",
      );
      continue;
    }
    if (
      previous.blockedOrigins?.length ||
      current.blockedOrigins?.length ||
      previous.performance.unresolvedTransferResources ||
      current.performance.unresolvedTransferResources
    )
      reasons.push(
        "Blocked/opaque resources make comparable transfer evidence incomplete.",
      );
    for (const [metric, budget, label] of METRICS) {
      const before = previous.performance[metric],
        after = current.performance[metric];
      if (!Number.isFinite(before) || !Number.isFinite(after)) {
        reasons.push("Missing measurement: " + label);
        continue;
      }
      const percent = before > 0 ? ((after - before) / before) * 100 : null,
        absoluteFail = after > budgets[budget],
        regressionFail =
          percent !== null && percent > budgets.maxRegressionPercent;
      rows.push({
        viewport: key(current),
        metric,
        label,
        baseline: before,
        target: after,
        deltaPercent: percent === null ? null : Number(percent.toFixed(2)),
        budget: budgets[budget],
        status: absoluteFail || regressionFail ? "Fail" : "Pass",
      });
    }
  }
  const knownFailure =
    rows.some((r) => r.status === "Fail") ||
    baseline.status === "Fail" ||
    target.status === "Fail";
  if (baseline.status !== "Pass" || target.status !== "Pass")
    reasons.push(
      "Both browser workflows must pass their functional/content checks.",
    );
  return {
    status: knownFailure ? "Fail" : reasons.length ? "Untested" : "Pass",
    reasons: [...new Set(reasons)],
    rows,
    budgets,
    baselineId: baseline.id,
    targetId: target.id,
    note: "Single synthetic observations under recorded conditions. This is not field Core Web Vitals, load capacity or a p95/p99 benchmark.",
  };
}
module.exports = { comparePerformance, METRICS };
