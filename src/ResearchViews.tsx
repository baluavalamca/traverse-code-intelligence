import { useEffect, useState } from "react";
import {
  BookOpen,
  Download,
  Globe,
  Play,
  Search,
  ShieldCheck,
  Square,
} from "lucide-react";
import type { PlatformState, RecordData } from "./PlatformViews";
import type { WorkbenchRepo } from "./workbench-types";
export interface ResearchAPI {
  performanceCompare: (id: string, input: RecordData) => Promise<RecordData>;
  mcpConfig: (input: RecordData) => Promise<RecordData>;
  mcpDiscover: (id: string) => Promise<RecordData>;
  mcpCall: (id: string, input: RecordData) => Promise<RecordData>;
  mcpSearch: (id: string, input: RecordData) => Promise<RecordData[]>;
  knowledgeIndex: (id: string, input: RecordData) => Promise<RecordData>;
  knowledgeClear: (id: string) => Promise<boolean>;
  knowledgeEmbed: (id: string, input: RecordData) => Promise<RecordData>;
  knowledgeSearch: (id: string, input: RecordData) => Promise<RecordData>;
  architectureCreate: (id: string, input: RecordData) => Promise<RecordData>;
  architectureReview: (id: string, input: RecordData) => Promise<RecordData>;
  architectureReport: (id: string) => Promise<string>;
  browserRun: (id: string, input: RecordData) => Promise<RecordData>;
  browserScreenshot: (id: string, file: string) => Promise<string>;
  browserExport: (id: string, file: string) => Promise<boolean>;
  browserCapture: (id: string) => Promise<RecordData>;
}
type Props = {
  repo: WorkbenchRepo;
  state: PlatformState;
  onRefresh: () => Promise<void>;
  notify: (text: string) => void;
};
const fail = (e: unknown) => (e instanceof Error ? e.message : String(e));
function useTask(notify: Props["notify"]) {
  const [busy, setBusy] = useState(false),
    [operation, setOperation] = useState("");
  useEffect(() => window.desktop?.onOperation((o) => setOperation(o.id)), []);
  async function run(action: () => Promise<void>) {
    if (!window.desktop) {
      notify("Open the Electron application for this workflow.");
      return;
    }
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notify(fail(error));
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    cancel: (
      <button
        type="button"
        disabled={!busy || !operation}
        onClick={() => window.desktop?.cancelOperation(operation)}
      >
        <Square size={14} />
        Cancel
      </button>
    ),
  };
}
const List = ({ rows }: { rows: string[] }) => (
  <ul className="review-list">
    {rows.map((row, i) => (
      <li key={i}>{row}</li>
    ))}
  </ul>
);

export function ResearchDesk({ repo, state, onRefresh, notify }: Props) {
  const catalog = state.mcp || [],
    [provider, setProvider] = useState("microsoft"),
    [config, setConfig] = useState<RecordData>({}),
    [token, setToken] = useState(""),
    [persist, setPersist] = useState(false),
    [tool, setTool] = useState(""),
    [args, setArgs] = useState("{}"),
    [approved, setApproved] = useState(false),
    [output, setOutput] = useState<RecordData | null>(null),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState(["microsoft"]),
    [send, setSend] = useState(false),
    [batch, setBatch] = useState<RecordData[]>([]);
  const task = useTask(notify),
    active = catalog.find((p: RecordData) => p.id === provider),
    tools = active?.connection?.tools || [];
  useEffect(() => {
    setConfig(active?.config || {});
    setTool("");
    setApproved(false);
    setToken("");
  }, [provider, active?.config]);
  function chooseTool(name: string) {
    setTool(name);
    setApproved(false);
    const schema = tools.find((t: RecordData) => t.name === name)?.inputSchema;
    const value: RecordData = {};
    for (const key of schema?.required || [])
      value[key] =
        schema.properties?.[key]?.default ??
        (schema.properties?.[key]?.type === "string"
          ? ""
          : schema.properties?.[key]?.type === "array"
            ? []
            : null);
    if (schema?.properties?.query) value.query = query;
    setArgs(JSON.stringify(value, null, 2));
  }
  useEffect(() => {
    if (output)
      document
        .getElementById("research-result")
        ?.scrollIntoView({ block: "start" });
  }, [output?.checkedAt]);
  return (
    <>
      <section className="panel">
        <div className="section-heading">
          <h2>Research connectors</h2>
          <span className="badge">10-source shortlist</span>
        </div>
        <div className="padded">
          <p>
            Discover vendor tools, review their schemas and run an explicit
            research request. This is a fit-based shortlist, not a universal
            ranking. Keys, paid plans or separately started local servers may be
            required.
          </p>
          <div className="connector-grid">
            {catalog.map((p: RecordData) => (
              <button
                className={
                  "connector-card " + (provider === p.id ? "active" : "")
                }
                key={p.id}
                onClick={() => setProvider(p.id)}
              >
                <strong>{p.name}</strong>
                <small>{p.category}</small>
                <span className="badge">{p.connection.status}</span>
                <small>
                  {p.config.enabled ? "Enabled" : "Disabled"} ·{" "}
                  {p.credential
                    ? "Token configured"
                    : p.config.auth === "none"
                      ? "No token selected"
                      : "No token configured"}
                </small>
              </button>
            ))}
          </div>
        </div>
      </section>
      {active && (
        <div className="two-col spaced">
          <section className="panel">
            <div className="section-heading">
              <h2>{active.name} connection</h2>
              <Globe size={17} />
            </div>
            <form
              className="padded form"
              onSubmit={(e) => {
                e.preventDefault();
                task.run(async () => {
                  await window.desktop!.mcpConfig({
                    config,
                    token: token || undefined,
                    persist,
                  });
                  await onRefresh();
                  setToken("");
                  notify(
                    "Connector configuration saved. Connect to discover its current tools.",
                  );
                });
              }}
            >
              <p className="muted">{active.note}</p>
              <code className="wrap-text">Official setup: {active.docs}</code>
              <label>
                Endpoint URL
                <input
                  type="url"
                  required
                  value={config.endpoint || ""}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, endpoint: e.target.value }))
                  }
                />
              </label>
              <div className="form-pair">
                <label>
                  Transport
                  <select
                    value={config.transport || "http"}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, transport: e.target.value }))
                    }
                  >
                    <option value="http">Streamable HTTP</option>
                    <option value="sse">Legacy SSE</option>
                  </select>
                </label>
                <label>
                  Authentication
                  <select
                    value={config.auth || "none"}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, auth: e.target.value }))
                    }
                  >
                    <option value="none">None / keyless</option>
                    <option value="bearer">Bearer token</option>
                    <option value="x-api-key">x-api-key header</option>
                    {provider === "brightdata" && (
                      <option value="query-token">
                        Vendor query-token mode
                      </option>
                    )}
                  </select>
                </label>
              </div>
              <label>
                Token <small>Leave empty to retain the configured token</small>
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={persist}
                  onChange={(e) => setPersist(e.target.checked)}
                />
                Save this token with OS-backed encryption
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={!!config.enabled}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, enabled: e.target.checked }))
                  }
                />
                Enable this connector
              </label>
              <div className="action-row">
                <button disabled={task.busy}>Save configuration</button>
                <button
                  type="button"
                  disabled={task.busy || !active.config.enabled}
                  onClick={() =>
                    task.run(async () => {
                      const connected =
                        await window.desktop!.mcpDiscover(provider);
                      await onRefresh();
                      notify(
                        `${connected.tools.length} tools discovered from ${active.name}.`,
                      );
                    })
                  }
                >
                  Connect & discover
                </button>
                {task.cancel}
                <button
                  type="button"
                  disabled={task.busy || !active.credential}
                  onClick={() =>
                    task.run(async () => {
                      await window.desktop!.mcpConfig({
                        config,
                        clearToken: true,
                      });
                      await onRefresh();
                      setToken("");
                    })
                  }
                >
                  Remove token
                </button>
              </div>
              {active.connection.error && (
                <p role="alert" className="gap">
                  {active.connection.error}
                </p>
              )}
              <small>
                Discovery sends no repository source. Third-party calls can
                consume your account quota. OAuth sign-in and local-server
                installation are not performed by this client.
              </small>
            </form>
          </section>
          <section className="panel">
            <div className="section-heading">
              <h2>Reviewed tool call</h2>
              <ShieldCheck size={17} />
            </div>
            <form
              className="padded form"
              onSubmit={(e) => {
                e.preventDefault();
                task.run(async () => {
                  setOutput(
                    await window.desktop!.mcpCall(repo.id, {
                      provider,
                      tool,
                      args: JSON.parse(args),
                      approved,
                      saveEvidence: true,
                    }),
                  );
                  await onRefresh();
                });
              }}
            >
              <label>
                Discovered tool
                <select
                  value={tool}
                  onChange={(e) => chooseTool(e.target.value)}
                >
                  <option value="">Connect and select a tool</option>
                  {tools.map((t: RecordData) => (
                    <option key={t.name} value={t.name} disabled={!t.allowed}>
                      {t.name}
                      {t.allowed ? "" : " · outside research allowlist"}
                    </option>
                  ))}
                </select>
              </label>
              {tool && (
                <>
                  <p className="muted">
                    {
                      tools.find((t: RecordData) => t.name === tool)
                        ?.description
                    }
                  </p>
                  <details>
                    <summary>Current input schema</summary>
                    <pre className="usage">
                      {JSON.stringify(
                        tools.find((t: RecordData) => t.name === tool)
                          ?.inputSchema,
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </>
              )}
              <label>
                Exact JSON arguments
                <textarea
                  rows={8}
                  value={args}
                  onChange={(e) => {
                    setArgs(e.target.value);
                    setApproved(false);
                  }}
                />
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                />
                Send these arguments to this provider and save the result as
                local research evidence
              </label>
              <button
                className="primary"
                disabled={task.busy || !tool || !approved || repo.sample}
              >
                <Play size={15} />
                Run research tool
              </button>
              <small>
                External results are untrusted evidence. Script/code execution,
                arbitrary Actors and autonomous browser interactions are outside
                this research allowlist.
              </small>
            </form>
          </section>
        </div>
      )}
      <section className="panel spaced">
        <div className="section-heading">
          <h2>Parallel research search</h2>
          <Search size={17} />
        </div>
        <form
          className="padded form"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(async () => {
              setBatch(
                await window.desktop!.mcpSearch(repo.id, {
                  query,
                  providers: selected,
                  approved: send,
                }),
              );
              await onRefresh();
            });
          }}
        >
          <label>
            Research question
            <input
              required
              minLength={2}
              maxLength={1500}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSend(false);
              }}
            />
          </label>
          <div className="provider-choices">
            {catalog.map((p: RecordData) => (
              <label className="check-label" key={p.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(p.id)}
                  disabled={
                    !p.config.enabled ||
                    (!selected.includes(p.id) && selected.length >= 3)
                  }
                  onChange={(e) =>
                    setSelected((v) =>
                      e.target.checked
                        ? [...v, p.id]
                        : v.filter((id) => id !== p.id),
                    )
                  }
                />
                {p.name}
              </label>
            ))}
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={send}
              onChange={(e) => setSend(e.target.checked)}
            />
            Send this query to the selected 1–3 providers; save returned
            evidence locally
          </label>
          <div className="action-row">
            <button
              className="primary"
              disabled={task.busy || repo.sample || !send || !selected.length}
            >
              Search selected sources
            </button>
            {task.cancel}
          </div>
          <small>
            Only simple discovered search schemas are automated. Other schemas
            remain available in the exact tool form. Failed providers retain
            explicit errors.
          </small>
        </form>
        {batch.map((r: RecordData, i: number) => (
          <details className="research-output" key={r.provider + i}>
            <summary>
              {r.provider} ·{" "}
              {r.error
                ? "Failed"
                : r.truncated
                  ? "Returned · truncated"
                  : "Returned"}
            </summary>
            <pre className="usage">{r.error || r.text}</pre>
          </details>
        ))}
      </section>
      {output && (
        <section id="research-result" className="panel spaced">
          <div className="section-heading">
            <h2>Research result</h2>
            <span className="badge">{output.trust}</span>
          </div>
          <div className="padded">
            <small>
              {output.provider} · {output.tool} · {output.checkedAt} ·{" "}
              {output.records?.length || 0} evidence records. Rebuild the
              knowledge index to retrieve newly saved evidence.
            </small>
            {output.truncated && (
              <p className="gap">Result truncated to the text budget.</p>
            )}
            <pre className="usage">
              {output.text ||
                "No text blocks returned; non-text blocks are not indexed."}
            </pre>
          </div>
        </section>
      )}
    </>
  );
}

export function KnowledgeDesk({ repo, state, onRefresh, notify }: Props) {
  const summary = state.knowledge?.[repo.id],
    task = useTask(notify),
    [source, setSource] = useState(false),
    [query, setQuery] = useState(""),
    [semantic, setSemantic] = useState(false),
    [share, setShare] = useState(false),
    [shareSource, setShareSource] = useState(false),
    [model, setModel] = useState("text-embedding-3-small"),
    [stale, setStale] = useState(false),
    [result, setResult] = useState<RecordData | null>(null);
  useEffect(() => {
    setResult(null);
    setShare(false);
    setShareSource(false);
  }, [repo.id]);
  useEffect(() => {
    if (result)
      document
        .getElementById("knowledge-result")
        ?.scrollIntoView({ block: "start" });
  }, [result?.id]);
  useEffect(() => {
    if (!summary?.embedding) setSemantic(false);
  }, [summary?.embedding]);
  return (
    <>
      <div className="two-col">
        <section className="panel">
          <div className="section-heading">
            <h2>Local evidence index</h2>
            <BookOpen size={17} />
          </div>
          <div className="padded form">
            <p>
              Repository metadata, standards findings, SQL objects and captured
              research are chunked with provenance and snapshot scope. Local
              BM25 search requires no model or external service.
            </p>
            <label className="check-label">
              <input
                type="checkbox"
                checked={source}
                onChange={(e) => setSource(e.target.checked)}
              />
              Also index bounded source files locally
            </label>
            <div className="action-row">
              <button
                disabled={task.busy || repo.sample}
                onClick={() =>
                  task.run(async () => {
                    await window.desktop!.knowledgeIndex(repo.id, {
                      includeSource: source,
                    });
                    await onRefresh();
                    setResult(null);
                  })
                }
              >
                Build / rebuild index
              </button>
              <button
                disabled={task.busy || !summary}
                onClick={() =>
                  task.run(async () => {
                    await window.desktop!.knowledgeClear(repo.id);
                    await onRefresh();
                    setResult(null);
                  })
                }
              >
                Clear this index
              </button>
            </div>
            <small>
              Rebuilding replaces chunks and removes their old vectors. Captured
              research remains available for rebuilding. Source sharing requires
              separate approval.
            </small>
            {summary && (
              <>
                <div className="research-metrics">
                  <span>
                    <strong>{summary.chunks}</strong> chunks
                  </span>
                  <span>
                    <strong>{summary.sourceFiles}</strong> source files
                  </span>
                  <span>
                    <strong>{summary.embedding?.embedded || 0}</strong> embedded
                    chunks
                  </span>
                </div>
                <code className="wrap-text">Snapshot: {summary.commit}</code>
                <small>
                  Indexed {new Date(summary.indexedAt).toLocaleString()}
                </small>
                <List rows={summary.gaps || []} />
              </>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>Optional semantic retrieval</h2>
          </div>
          <div className="padded form">
            <p>
              Use the existing OpenAI credential to embed approved text, then
              combine semantic and keyword rankings using reciprocal-rank
              fusion. No embeddings are sent automatically.
            </p>
            <label>
              Embedding model
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                <option>text-embedding-3-small</option>
                <option>text-embedding-3-large</option>
              </select>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={share}
                onChange={(e) => setShare(e.target.checked)}
              />
              Allow this provider to receive indexed metadata/research text and
              semantic search queries
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={shareSource}
                onChange={(e) => setShareSource(e.target.checked)}
              />
              Also allow indexed source-code chunks to be embedded
            </label>
            <div className="action-row">
              <button
                disabled={task.busy || !summary || !share || repo.sample}
                onClick={() =>
                  task.run(async () => {
                    const r = await window.desktop!.knowledgeEmbed(repo.id, {
                      model,
                      allowShare: share,
                      allowSource: shareSource,
                    });
                    await onRefresh();
                    notify(
                      `${r.embedded} chunks embedded; ${r.remaining} eligible chunks remain.`,
                    );
                  })
                }
              >
                Embed next batch (up to 32)
              </button>
              {task.cancel}
            </div>
            <small>
              Provider usage may be billable. Coverage remains explicit; a
              partial batch covers only the embedded chunks. Review retrieval
              relevance and citation coverage for your repository.
            </small>
          </div>
        </section>
      </div>
      <section className="panel spaced">
        <div className="section-heading">
          <h2>Search repository and research evidence</h2>
        </div>
        <form
          className="padded form"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(async () =>
              setResult(
                await window.desktop!.knowledgeSearch(repo.id, {
                  query,
                  useSemantic: semantic,
                  allowShare: share,
                  includeStale: stale,
                  limit: 8,
                }),
              ),
            );
          }}
        >
          <label>
            Question / symbol / SQL object
            <input
              required
              minLength={2}
              maxLength={1500}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="provider-choices">
            <label className="check-label">
              <input
                type="checkbox"
                checked={semantic}
                disabled={!summary?.embedding}
                onChange={(e) => setSemantic(e.target.checked)}
              />
              Hybrid semantic + keyword search
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={stale}
                onChange={(e) => setStale(e.target.checked)}
              />
              Include external evidence older than 30 days
            </label>
          </div>
          <button
            className="primary"
            disabled={
              task.busy || !summary || repo.sample || (semantic && !share)
            }
          >
            <Search size={15} />
            Retrieve evidence
          </button>
        </form>
        {result && (
          <div id="knowledge-result" className="padded">
            <p className="muted">
              {result.algorithm} · {result.results.length} results ·{" "}
              {result.characters} characters · {result.availableChunks}/
              {result.totalChunks} eligible chunks
            </p>
            {result.warning && <p className="gap">{result.warning}</p>}
            <div className="evidence-results">
              {result.results.map((r: RecordData) => (
                <details className="catalog-card" key={r.id}>
                  <summary>
                    <strong>{r.title}</strong>
                    <span className="badge">
                      {r.trust}
                      {r.stale ? " · stale" : ""}
                    </span>
                  </summary>
                  <code className="wrap-text">{r.id}</code>
                  <p className="muted wrap-text">
                    {r.url || `${r.file || "Inventory"}:${r.line}`} ·{" "}
                    {r.sensitivity} · score {r.score}
                  </p>
                  <pre className="usage">{r.text}</pre>
                </details>
              ))}
            </div>
            <small>
              Retrieval returns evidence, not a generated answer. Agent desk can
              use this index with validated citation IDs and its existing
              sharing controls.
            </small>
          </div>
        )}
      </section>
    </>
  );
}

const CRITERIA: Record<string, string> = {
  continuity: "Business continuity",
  delivery: "Delivery feasibility",
  maintainability: "Maintainability",
  dataSafety: "Data safety",
  operability: "Operability",
  portability: "Portability",
  security: "Security assurance",
  performance: "Performance efficiency",
};
export function ArchitectureStudio({ repo, state, onRefresh, notify }: Props) {
  const task = useTask(notify),
    [form, setForm] = useState<RecordData>({
      goal: "",
      targetPlatform: "Undecided",
      availability: "Unknown",
      scale: "Unknown",
      recovery: "Unknown",
      dataConstraints: "Unknown",
      teamConstraints: "Unknown",
      deadlineBudget: "Unknown",
      securityRequirements: "Unknown",
      performanceTargets: "Unknown",
    }),
    [weights, setWeights] = useState<Record<string, number>>({
      continuity: 5,
      delivery: 3,
      maintainability: 4,
      dataSafety: 5,
      operability: 4,
      portability: 2,
      security: 5,
      performance: 4,
    }),
    [ratingText, setRatingText] = useState(""),
    [owner, setOwner] = useState(""),
    [note, setNote] = useState(""),
    [selected, setSelected] = useState("");
  const plans = (state.architectures || [])
      .filter((p: RecordData) => p.repoId === repo.id)
      .slice()
      .reverse(),
    plan = plans.find((p: RecordData) => p.id === selected) || plans[0],
    winner = plan?.alternatives.find(
      (a: RecordData) => a.id === plan.recommended,
    );
  useEffect(() => {
    setSelected("");
    setOwner("");
    setNote("");
  }, [repo.id]);
  const field = (key: string, label: string) => (
    <label>
      {label}
      <input
        value={form[key] || ""}
        onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))}
      />
    </label>
  );
  useEffect(() => {
    if (selected)
      document
        .getElementById("architecture-decision")
        ?.scrollIntoView({ block: "start" });
  }, [selected, plan?.id]);
  return (
    <>
      <section className="panel">
        <div className="section-heading">
          <h2>Requirements → alternatives → architecture decision</h2>
          <span className="badge">Principal architect workflow</span>
        </div>
        <form
          className="padded form"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(async () => {
              const next = await window.desktop!.architectureCreate(repo.id, {
                ...form,
                weights,
                ...(ratingText.trim()
                  ? { ratings: JSON.parse(ratingText) }
                  : {}),
              });
              setSelected(next.id);
              await onRefresh();
              notify("Architecture comparison ready for review.");
            });
          }}
        >
          <label>
            Migration objective
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={2500}
              value={form.goal}
              onChange={(e) => setForm((v) => ({ ...v, goal: e.target.value }))}
              placeholder="Business outcome, current constraint and the change you need"
            />
          </label>
          <div className="form-pair">
            {field("targetPlatform", "Target platform / runtime")}
            {field("availability", "Availability and cutover requirements")}
            {field("scale", "Workload and data scale")}
            {field("recovery", "RTO / RPO and rollback constraints")}
            {field(
              "dataConstraints",
              "Data residency, permissions and consistency",
            )}
            {field("teamConstraints", "Team skills and operating constraints")}
            {field("deadlineBudget", "Deadline and budget constraints")}
            {field(
              "securityRequirements",
              "Security requirements and trust boundaries",
            )}
            {field(
              "performanceTargets",
              "Performance SLOs, workload and regression targets",
            )}
          </div>
          <details>
            <summary>Decision weights and reviewable ratings</summary>
            <p className="muted">
              Weights are 0–5; ratings are 1–5. Defaults are explicit
              assumptions, not benchmarks. Higher is more favorable for the
              criterion.
            </p>
            <div className="weight-grid">
              {Object.entries(CRITERIA).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={1}
                    value={weights[key]}
                    onChange={(e) =>
                      setWeights((v) => ({
                        ...v,
                        [key]: Number(e.target.value),
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <label>
              Optional complete ratings JSON
              <textarea
                rows={7}
                value={ratingText}
                onChange={(e) => setRatingText(e.target.value)}
                placeholder="Leave empty for explicit defaults, or provide harden/modernize/strangler/replatform rating objects"
              />
            </label>
            {plan && (
              <button
                type="button"
                onClick={() =>
                  setRatingText(
                    JSON.stringify(
                      Object.fromEntries(
                        plan.alternatives.map((a: RecordData) => [
                          a.id,
                          a.ratings,
                        ]),
                      ),
                      null,
                      2,
                    ),
                  )
                }
              >
                Edit the current ratings
              </button>
            )}
          </details>
          <div className="action-row">
            <button className="primary" disabled={task.busy || repo.sample}>
              Compare and propose architecture
            </button>
            {task.cancel}
          </div>
          <small>
            Uses the pinned repository baseline and matching indexed evidence.
            The result is a provisional recommendation for the chosen criteria.
            It does not invent capacity, costs or guaranteed performance.
          </small>
        </form>
      </section>
      {plan && (
        <>
          <section id="architecture-decision" className="panel spaced">
            <div className="section-heading">
              <div>
                <h2>{winner?.name}</h2>
                <small>{plan.status}</small>
              </div>
              <button
                onClick={() =>
                  task.run(async () => {
                    await window.desktop!.saveReport(
                      await window.desktop!.architectureReport(plan.id),
                    );
                  })
                }
              >
                <Download size={15} />
                Export ADR
              </button>
            </div>
            <div className="padded form">
              <label>
                Saved architecture decisions
                <select
                  value={plan.id}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {plans.map((p: RecordData) => (
                    <option key={p.id} value={p.id}>
                      {new Date(p.time).toLocaleString()} · {p.status}
                    </option>
                  ))}
                </select>
              </label>
              <p>{winner?.pattern}</p>
              <p className="muted">{winner?.tradeoff}</p>
              {plan.assessment && (
                <>
                  <h3>Repository-specific assessment</h3>
                  <div className="research-metrics">
                    <span>
                      <strong>{plan.baseline.dependencies}</strong> dependencies
                    </span>
                    <span>
                      <strong>{plan.baseline.sqlObjects}</strong> SQL objects
                    </span>
                    <span>
                      <strong>
                        {plan.baseline.standardsErrors ?? "Unknown"}
                      </strong>{" "}
                      standards errors
                    </span>
                  </div>
                  <div className="catalog-grid">
                    {plan.assessment.capabilityCandidates.map(
                      (c: RecordData) => (
                        <article className="catalog-card" key={c.name}>
                          <strong>{c.name}</strong>
                          <p>
                            {c.files} inventoried files · capability candidate
                          </p>
                          <code>{c.source}</code>
                        </article>
                      ),
                    )}
                  </div>
                  <List rows={plan.assessment.notes} />
                  <details>
                    <summary>
                      Baseline dependencies and architecture hotspots
                    </summary>
                    <pre className="usage">
                      {JSON.stringify(
                        {
                          dependencies: plan.assessment.dependencies,
                          sqlKinds: plan.assessment.sqlKinds,
                          hotspots: plan.assessment.hotspots,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </>
              )}
              <div className="architecture-comparison">
                {plan.alternatives.map((a: RecordData) => (
                  <article
                    className={
                      "catalog-card " +
                      (a.id === plan.recommended ? "recommended" : "")
                    }
                    key={a.id}
                  >
                    <div>
                      <strong>{a.name}</strong>
                      <span className="badge">{a.score}/100</span>
                    </div>
                    <p>{a.tradeoff}</p>
                    <small>{a.ratingOrigin}</small>
                    <dl className="rating-list">
                      {Object.entries(CRITERIA).map(([key, label]) => (
                        <div key={key}>
                          <dt>{label}</dt>
                          <dd>
                            {a.ratings[key]??"Unassessed"}/5 · weight {plan.weights[key]??0}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </article>
                ))}
              </div>
              {plan.ties.length > 1 && (
                <p className="gap">
                  Near tie: {plan.ties.join(", ")}. Revisit requirements and
                  ratings before choosing.
                </p>
              )}
              <h3>Target responsibilities</h3>
              <div className="target-components">
                {plan.components.map((c: RecordData) => (
                  <article key={c.id}>
                    <strong>{c.name}</strong>
                    <p>{c.responsibility}</p>
                  </article>
                ))}
              </div>
              <h3>Migration sequence and acceptance gates</h3>
              {plan.phases.map((p: RecordData, i: number) => (
                <details className="phase-card" key={p.name} open={i === 0}>
                  <summary>
                    {i + 1}. {p.name}
                  </summary>
                  <List rows={p.deliverables} />
                  <p>
                    <strong>Gate:</strong> {p.gate}
                  </p>
                </details>
              ))}
              <h3>Evidence and open decisions</h3>
              {plan.evidence.map((r: RecordData) => (
                <p className="muted wrap-text" key={r.id}>
                  <code>{r.id}</code> · {r.title} ·{" "}
                  {r.url || `${r.file || "Inventory"}:${r.line || 1}`}
                </p>
              ))}
              <List rows={plan.gaps} />
              <div className="form-pair">
                <label>
                  Architecture review owner
                  <input
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  />
                </label>
                <label>
                  Review rationale / open-gate disposition
                  <textarea
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              </div>
              <button
                disabled={task.busy || !owner.trim() || !note.trim()}
                onClick={() =>
                  task.run(async () => {
                    await window.desktop!.architectureReview(plan.id, {
                      owner,
                      note,
                    });
                    await onRefresh();
                  })
                }
              >
                Record architecture review
              </button>
              {plan.review && (
                <small>
                  Reviewed by {plan.review.owner} · {plan.review.time}.
                  Implementation and external verification gates remain
                  separate.
                </small>
              )}
              <small>
                A current architecture decision links to subsequent migration
                proposals. Its owner review is required before applying a linked
                proposal.
              </small>
            </div>
          </section>
        </>
      )}
    </>
  );
}

export function BrowserDesk({ repo, state, onRefresh, notify }: Props) {
  const task = useTask(notify),
    [url, setUrl] = useState("http://127.0.0.1:3000"),
    [origins, setOrigins] = useState("http://127.0.0.1:3000"),
    [browser, setBrowser] = useState("msedge"),
    [responsive, setResponsive] = useState(true),
    [steps, setSteps] = useState(
      '[\n  {"action":"expectText","text":"Your expected heading"}\n]',
    ),
    [interact, setInteract] = useState(false),
    [trace, setTrace] = useState(false),
    [strict, setStrict] = useState(true),
    [migrationId, setMigrationId] = useState(""),
    [side, setSide] = useState("baseline"),
    [attest, setAttest] = useState(false),
    [completed, setCompleted] = useState(""),
    [previews, setPreviews] = useState<Record<string, string>>({});
  const records = (state.browserRuns || [])
    .filter((r: RecordData) => r.repoId === repo.id)
    .slice()
    .reverse();
  useEffect(() => setPreviews({}), [repo.id]);
  useEffect(() => {
    if (completed)
      document
        .getElementById("browser-run-" + completed)
        ?.scrollIntoView({ block: "start" });
  }, [completed, records[0]?.id]);
  return (
    <>
      <section className="panel">
        <div className="section-heading">
          <h2>Playwright browser and responsive test lab</h2>
          <Globe size={17} />
        </div>
        <form
          className="padded form"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(async () => {
              const result = await window.desktop!.browserRun(repo.id, {
                url,
                allowedOrigins: origins.split(/\s+/).filter(Boolean),
                browser,
                steps: JSON.parse(steps),
                allowInteractions: interact,
                trace,
                failOnConsoleErrors: strict,
                ...(migrationId
                  ? {
                      migration: {
                        id: migrationId,
                        side,
                        attestServedSnapshot: attest,
                      },
                    }
                  : {}),
                viewports: responsive
                  ? [375, 768, 1024, 1440].map((width) => ({
                      width,
                      height: 1000,
                    }))
                  : [{ width: 1440, height: 1000 }],
              });
              setCompleted(result.id);
              await onRefresh();
              notify(
                `Browser workflow ${result.status.toLowerCase()} across ${result.runs.length} viewports.`,
              );
            });
          }}
        >
          <div className="form-pair">
            <label>
              Application / public page URL
              <input
                required
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  try {
                    setOrigins(new URL(e.target.value).origin);
                  } catch {}
                }}
              />
            </label>
            <label>
              Installed browser
              <select
                value={browser}
                onChange={(e) => setBrowser(e.target.value)}
              >
                <option value="msedge">Microsoft Edge</option>
                <option value="chrome">Google Chrome</option>
              </select>
            </label>
          </div>
          <label>
            Allowed origins{" "}
            <small>
              One per line; include approved asset/API origins required by the
              page
            </small>
            <textarea
              rows={3}
              value={origins}
              onChange={(e) => setOrigins(e.target.value)}
            />
          </label>
          <label>
            Reviewed steps JSON
            <textarea
              rows={8}
              value={steps}
              onChange={(e) => {
                setSteps(e.target.value);
                setInteract(false);
              }}
            />
          </label>
          <details>
            <summary>Associate this run with a migration snapshot</summary>
            <div className="form-pair">
              <label>
                Migration
                <select
                  value={migrationId}
                  onChange={(e) => {
                    setMigrationId(e.target.value);
                    setAttest(false);
                  }}
                >
                  <option value="">Unbound browsing / test evidence</option>
                  {state.migrations
                    .filter((m) => m.repoId === repo.id && m.worktree)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id.slice(0, 8)} · {m.state}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Served snapshot
                <select
                  value={side}
                  onChange={(e) => {
                    setSide(e.target.value);
                    setAttest(false);
                  }}
                >
                  <option value="baseline">Baseline</option>
                  <option value="target">Isolated target branch</option>
                </select>
              </label>
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                checked={attest}
                disabled={!migrationId}
                onChange={(e) => setAttest(e.target.checked)}
              />
              I confirm this URL serves the selected snapshot. Source
              fingerprints are checked before/after the run; serving provenance
              is my attestation.
            </label>
          </details>
          <details>
            <summary>Supported action format</summary>
            <pre className="usage">
              {
                '[{"action":"goto","url":"http://127.0.0.1:3000"},\n {"action":"fill","role":"textbox","name":"Search","text":"orders"},\n {"action":"click","role":"button","name":"Search"},\n {"action":"expectText","text":"Orders"}]'
              }
            </pre>
            <small>
              Actions: goto, click, fill, expectText, expectURL. Use accessible
              role/name or an explicit selector for interactions. Up to 12
              steps, four viewports and a bounded runtime; no arbitrary script
              evaluation.
            </small>
          </details>
          <div className="provider-choices">
            <label className="check-label">
              <input
                type="checkbox"
                checked={responsive}
                onChange={(e) => setResponsive(e.target.checked)}
              />
              375 / 768 / 1024 / 1440 px
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={strict}
                onChange={(e) => setStrict(e.target.checked)}
              />
              Fail on observed console/runtime errors
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={trace}
                onChange={(e) => setTrace(e.target.checked)}
              />
              Capture trace (includes page content)
            </label>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={interact}
              onChange={(e) => setInteract(e.target.checked)}
            />
            Approve click/fill steps, including their effects on this
            application
          </label>
          <div className="action-row">
            <button
              className="primary"
              disabled={task.busy || repo.sample || (!!migrationId && !attest)}
            >
              <Play size={15} />
              Run isolated browser workflow
            </button>
            {task.cancel}
          </div>
          <small>
            Uses a fresh browser context, not your signed-in profile. Missing
            browsers produce Untested. Pages execute their own JavaScript; route
            filtering is not a full network sandbox. Browser binaries are not
            downloaded automatically.
          </small>
        </form>
      </section>
      {records.map((record: RecordData) => (
        <section
          id={"browser-run-" + record.id}
          className="panel spaced"
          key={record.id}
        >
          <div className="section-heading">
            <div>
              <h2>Browser run · {record.status}</h2>
              <small>
                {new Date(record.time).toLocaleString()} ·{" "}
                {record.browser || "Browser unavailable"}
              </small>
            </div>
            <button
              disabled={!record.runs.some((r: RecordData) => r.screenshot)}
              onClick={() =>
                task.run(async () => {
                  await window.desktop!.browserCapture(record.id);
                  notify(
                    "Page text saved as local evidence. Rebuild the knowledge index to retrieve it.",
                  );
                })
              }
            >
              Capture page text as evidence
            </button>
          </div>
          <div className="padded">
            <p className="muted wrap-text">{record.url}</p>
            <p className="muted">{record.note}</p>
            <div className="browser-results">
              {record.runs.map((r: RecordData, i: number) => {
                const key = record.id + ":" + r.screenshot;
                return (
                  <article className="catalog-card" key={i}>
                    <div>
                      <strong>
                        {r.viewport.width} × {r.viewport.height}
                      </strong>
                      <span className="badge">{r.status}</span>
                    </div>
                    <p>{r.title || r.error}</p>
                    <p className="muted">
                      {r.overflow
                        ? "Horizontal overflow detected"
                        : r.meaningful
                          ? "Meaningful content; no document overflow"
                          : "Content checks incomplete"}
                    </p>
                    {r.performance && (
                      <details>
                        <summary>Measured lab performance</summary>
                        <pre className="usage">
                          {JSON.stringify(r.performance, null, 2)}
                        </pre>
                      </details>
                    )}
                    {r.security && (
                      <details>
                        <summary>
                          Passive main-response security signals
                        </summary>
                        <pre className="usage">
                          {JSON.stringify(r.security, null, 2)}
                        </pre>
                      </details>
                    )}
                    {r.screenshot && (
                      <button
                        disabled={task.busy}
                        onClick={() =>
                          task.run(async () => {
                            const image =
                              await window.desktop!.browserScreenshot(
                                record.id,
                                r.screenshot,
                              );
                            setPreviews((v) => ({ ...v, [key]: image }));
                          })
                        }
                      >
                        Load screenshot
                      </button>
                    )}
                    {r.screenshot && (
                      <button
                        disabled={task.busy}
                        onClick={() =>
                          task.run(async () => {
                            await window.desktop!.browserExport(
                              record.id,
                              r.screenshot,
                            );
                          })
                        }
                      >
                        Save screenshot
                      </button>
                    )}
                    {r.trace && (
                      <button
                        disabled={task.busy}
                        onClick={() =>
                          task.run(async () => {
                            await window.desktop!.browserExport(
                              record.id,
                              r.trace,
                            );
                          })
                        }
                      >
                        Save trace
                      </button>
                    )}
                    {previews[key] && (
                      <img
                        className="browser-preview"
                        src={previews[key]}
                        alt={`${r.viewport.width}px browser verification of ${r.title || "page"}`}
                      />
                    )}
                    <details>
                      <summary>Assertions and observed issues</summary>
                      <pre className="usage">
                        {JSON.stringify(
                          {
                            checks: r.checks,
                            errors: r.errors,
                            blockedOrigins: r.blockedOrigins,
                            trace: r.trace,
                          },
                          null,
                          2,
                        )}
                      </pre>
                    </details>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
