import { useEffect, useState } from "react";
import { Activity, Download, ShieldCheck } from "lucide-react";
import type { WorkbenchRepo } from "./workbench-types";
import type { PlatformState, RecordData } from "./PlatformViews";
export function QualityView({
  repo,
  state,
  onRefresh,
  notify,
}: {
  repo: WorkbenchRepo;
  state: PlatformState;
  onRefresh: () => Promise<void>;
  notify: (text: string) => void;
}) {
  const audit = repo.standards,
    quality = audit?.quality,
    [scope, setScope] = useState("all"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [baseline, setBaseline] = useState(""),
    [target, setTarget] = useState("");
  const runs = (state.browserRuns || []).filter(
      (r: RecordData) => r.repoId === repo.id,
    ),
    comparisons = (state.performanceComparisons || [])
      .filter((c: RecordData) => c.repoId === repo.id)
      .slice()
      .reverse();
  const security = (audit?.findings || []).filter(
      (f) =>
        f.rule.startsWith("security-") ||
        ["hardcoded-secret", "no-eval", "sql-dynamic-query"].includes(f.rule),
    ),
    performance = (audit?.findings || []).filter(
      (f) =>
        f.rule.startsWith("performance-") ||
        [
          "design-query-in-loop",
          "sql-complex-query",
          "sql-select-star",
        ].includes(f.rule),
    );
  const rows = [
    ...(scope === "performance" ? [] : security),
    ...(scope === "security" ? [] : performance),
  ].filter((f) =>
    `${f.rule} ${f.file} ${f.message}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  useEffect(() => {
    setPage(0);
  }, [scope, query, repo.id]);
  useEffect(() => {
    setBaseline("");
    setTarget("");
  }, [repo.id]);
  async function action(fn: () => Promise<void>) {
    if (!window.desktop) return;
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="panel quality-overview">
        <div className="section-heading">
          <div>
            <h2>Application security & performance</h2>
            <small>
              Static candidates, assurance gaps and measured migration evidence
            </small>
          </div>
          <div className="action-row">
            <button
              disabled={busy || repo.sample}
              onClick={() =>
                action(async () => {
                  await window.desktop!.scanStandards(repo.id);
                  await onRefresh();
                  notify(
                    "Security/performance candidates refreshed for this snapshot.",
                  );
                })
              }
            >
              Rescan snapshot
            </button>
            <button
              disabled={!audit || repo.sample}
              onClick={() =>
                action(async () => {
                  await window.desktop!.saveReport(
                    await window.desktop!.standardsReport(repo.id),
                  );
                })
              }
            >
              <Download size={14} />
              Export assessment
            </button>
          </div>
        </div>
        <div className="padded">
          <p>
            Review code/configuration risks alongside actual test evidence. A
            clean static list is not a security certification, and a hotspot is
            not a measured performance regression.
          </p>
          {quality ? (
            <>
              <div className="standards-summary">
                <div>
                  <strong>{security.length}</strong>
                  <small>Security candidates</small>
                </div>
                <div>
                  <strong>
                    {security.filter((f) => f.severity === "error").length}
                  </strong>
                  <small>Security errors</small>
                </div>
                <div>
                  <strong>{performance.length}</strong>
                  <small>Performance candidates</small>
                </div>
                <div>
                  <strong>
                    {
                      comparisons.filter((c: RecordData) => c.status === "Pass")
                        .length
                    }
                  </strong>
                  <small>Passing lab comparisons</small>
                </div>
              </div>
              <p className="muted">
                {quality.security.coverage}. {quality.performance.coverage}.
              </p>
            </>
          ) : (
            <div className="empty">
              Analyze or rescan a real repository to add this assessment.
            </div>
          )}
        </div>
      </section>
      {quality && (
        <>
          <div className="two-col spaced">
            <section className="panel quality-overview">
              <div className="section-heading">
                <h2>Security assurance gaps</h2>
                <ShieldCheck size={17} />
              </div>
              <div className="padded">
                {quality.security.assurance.map((check: RecordData) => (
                  <article className="policy-source" key={check.area}>
                    <strong>
                      {check.area} <span className="badge">{check.status}</span>
                    </strong>
                    <p>{check.action}</p>
                  </article>
                ))}
                <small>
                  Authorization, dependency advisories, exploitability and
                  sensitive-data handling need their actual tools and
                  owner-approved tests. This scanner does not infer their
                  absence from route names or missing syntax.
                </small>
              </div>
            </section>
            <section className="panel quality-overview">
              <div className="section-heading">
                <h2>Performance acceptance evidence</h2>
                <Activity size={17} />
              </div>
              <div className="padded">
                <ul className="review-list">
                  {quality.performance.requiredEvidence.map((text: string) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
                <p className="muted">
                  Use Browser lab to record navigation timing, transfer/request
                  counts, scripted action durations and passive main-response
                  header signals. Load capacity and tail latency require a
                  representative test environment.
                </p>
                <p className="muted">
                  Security/performance test commands remain separate from these
                  lab observations. Missing or stale verification stays
                  Untested.
                </p>
              </div>
            </section>
          </div>
          <section className="panel spaced">
            <div className="section-heading">
              <h2>Evidence-linked candidates</h2>
              <span className="count">{rows.length}</span>
            </div>
            <div className="padded">
              <div className="catalog-controls">
                <label>
                  Assessment area
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  >
                    <option value="all">Security and performance</option>
                    <option value="security">Security</option>
                    <option value="performance">Performance</option>
                  </select>
                </label>
                <label>
                  File / rule / concern
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </div>
              <div className="catalog-grid">
                {rows.slice(page * 24, page * 24 + 24).map((f) => (
                  <article className="catalog-card" key={f.id}>
                    <div>
                      <strong>{f.rule}</strong>
                      <span className="badge">{f.severity}</span>
                    </div>
                    <code>
                      {f.file}:{f.line}
                    </code>
                    <p>{f.message}</p>
                    <small>{f.remediation}</small>
                  </article>
                ))}
              </div>
              {!rows.length && (
                <div className="empty">
                  No matching supported static candidates. Assurance work above
                  remains open.
                </div>
              )}
              <div className="catalog-pagination">
                <small>
                  {rows.length
                    ? `${page * 24 + 1}–${Math.min((page + 1) * 24, rows.length)}`
                    : "0"}{" "}
                  of {rows.length}
                </small>
                <div>
                  <button
                    disabled={!page}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <button
                    disabled={(page + 1) * 24 >= rows.length}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
      <section className="panel spaced">
        <div className="section-heading">
          <h2>Baseline → target lab comparison</h2>
        </div>
        <div className="padded form">
          <p>
            Compare matching browser, viewport and action plans. Bind each run
            in Browser lab to the appropriate migration snapshot when using it
            as migration evidence. URL-to-snapshot association is
            owner-attested.
          </p>
          <div className="form-pair">
            <label>
              Baseline run
              <select
                value={baseline}
                onChange={(e) => setBaseline(e.target.value)}
              >
                <option value="">Select baseline</option>
                {runs.map((r: RecordData) => (
                  <option key={r.id} value={r.id}>
                    {new Date(r.time).toLocaleString()} · {r.browser} ·{" "}
                    {r.binding?.side || "unbound"} · {r.status}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Target run
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Select target</option>
                {runs.map((r: RecordData) => (
                  <option key={r.id} value={r.id}>
                    {new Date(r.time).toLocaleString()} · {r.browser} ·{" "}
                    {r.binding?.side || "unbound"} · {r.status}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="primary"
            disabled={
              busy || !baseline || !target || baseline === target || repo.sample
            }
            onClick={() =>
              action(async () => {
                const result = await window.desktop!.performanceCompare(
                  repo.id,
                  { baselineId: baseline, targetId: target },
                );
                await onRefresh();
                notify(`Lab comparison: ${result.status}.`);
              })
            }
          >
            Compare measured evidence
          </button>
          <details>
            <summary>Snapshot regression budgets</summary>
            <pre className="usage">
              {JSON.stringify(audit?.policy.performance || {}, null, 2)}
            </pre>
            <small>
              Budgets are team data in .traverse/standards.json. Changes require
              a separately reviewed snapshot. Browser lab observations are not
              field Core Web Vitals or p95/p99 load-test results.
            </small>
          </details>
        </div>
        {comparisons.map((c: RecordData) => (
          <details className="research-output" key={c.id} open>
            <summary>
              {c.status} · {new Date(c.time).toLocaleString()} ·{" "}
              {c.migrationId ? "Migration linked" : "Unbound"}
            </summary>
            <p className="muted">{c.association}</p>
            {c.reasons.map((text: string) => (
              <p className="gap" key={text}>
                {text}
              </p>
            ))}
            <div className="catalog-grid">
              {c.rows.map((r: RecordData, i: number) => (
                <article className="catalog-card" key={i}>
                  <div>
                    <strong>{r.label}</strong>
                    <span className="badge">{r.status}</span>
                  </div>
                  <p>
                    {r.viewport}: {r.baseline.toFixed(2)} →{" "}
                    {r.target.toFixed(2)}
                  </p>
                  <small>
                    Budget ≤ {r.budget} · Change{" "}
                    {r.deltaPercent === null
                      ? "not comparable"
                      : r.deltaPercent + "%"}
                  </small>
                </article>
              ))}
            </div>
            <small>{c.note}</small>
          </details>
        ))}
      </section>
    </>
  );
}
