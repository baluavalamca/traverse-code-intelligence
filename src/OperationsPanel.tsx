import type { PlatformState } from "./PlatformViews";

export function OperationsPanel({
  state,
  onRefresh,
  notify,
}: {
  state: PlatformState;
  onRefresh: () => Promise<void>;
  notify: (message: string) => void;
}) {
  const health = state.operations;
  async function diagnostics() {
    try {
      if (!window.desktop) return;
      await window.desktop.saveArtifact({
        extension: "json",
        text: JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            health,
            repositories: state.repos.length,
            batches: state.batches.length,
            migrations: state.migrations.length,
            notice:
              "Local support summary; no source, credentials or absolute paths included.",
          },
          null,
          2,
        ),
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <section className="panel spaced operations-panel">
      <div className="section-heading">
        <h2>Workspace health & recovery</h2>
        <button
          onClick={() => onRefresh().catch((error) => notify(String(error)))}
        >
          Refresh health
        </button>
      </div>
      <div className="padded form">
        {!health ? (
          <p>Open the desktop app to inspect durable workspace storage.</p>
        ) : (
          <>
            <p>
              <strong>Storage: {health.persistence}</strong> · schema{" "}
              {health.schemaVersion} ·{" "}
              {(health.stateBytes / 1048576).toFixed(2)} MB
            </p>
            <p>
              Recovery: {health.recovery.status}.{" "}
              {health.recovery.note ||
                "No automatic checkpoint recovery was needed this session."}
            </p>
            <p>
              Previous durable checkpoint:{" "}
              {health.checkpoint ? "Available" : "Not yet available"}. A damaged
              current metadata file is preserved before checkpoint recovery. A
              checkpoint can omit the most recent changes.
            </p>
          </>
        )}
        <p className="gap">
          Checkpoints cover encrypted metadata. Repository snapshots, isolated
          branches and browser artifacts need a complete offline workspace
          backup. Close Traverse before copying its workspace folder, and
          restore using the same Windows account. Keep backups on an
          access-controlled device.
        </p>
        <p className="muted">
          This is a single-user local application. Source snapshots are local
          files; metadata encryption does not protect against other programs
          running as your Windows user. No automatic update feed is configured.
          Install only publisher-verified releases through your organization's
          release process.
        </p>
        <button onClick={diagnostics} disabled={!window.desktop}>
          Export support summary
        </button>
      </div>
    </section>
  );
}
