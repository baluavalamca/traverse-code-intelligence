# Traverse production readiness — 0.8.0

## Objective and non-goals

Provide a safer, recoverable Windows desktop migration workbench. This release closes locally reproducible defects and adds enforceable release gates. It is a pilot build until external acceptance evidence and publisher signing are completed. Non-goals: a multi-tenant hosted service, automatic deployment of migrated code, automatic database conversion, unrestricted execution of research tools, or a security certification.

## Assumptions and architecture decision record

The deployment is a single-user Windows Electron application. OS account access is its identity boundary. It has no public server or shared tenant database. Adding application login would not isolate files from other programs running as that same OS user. Enterprise sharing would require a separate authorization/tenant-isolation architecture.

Keep the current main/preload/renderer architecture. Native APIs, credentials and file access stay in main; the renderer is sandboxed and receives an explicit IPC contract. Repository code is never a host execution fallback. Optional migration commands run only in bounded, offline Docker containers. This machine has no usable Docker executable.

The portable distribution uses an explicit, manual, publisher-verified update process. No unauthenticated update feed or self-installing downloader is added. A managed auto-update service is a future deployment decision requiring a publisher identity, installer format and controlled release endpoint.

## Feature selection and project structure

`electron/store.cjs` owns versioned encrypted metadata, ordered asynchronous persistence, fsync-before-replacement and a previous durable checkpoint. `electron/platform.cjs` owns workflow transitions and per-migration exclusion. `electron/main.cjs` owns OS encryption, trusted IPC, single-instance operation and shutdown flushing. `src/OperationsPanel.tsx` shows storage/recovery health and exports a content-free support summary. `scripts/` contains backup/restore, release verification, evidence gates and a bounded reliability workload. Existing static standards, diagrams, research, retrieval and browser evidence remain in their current modules.

## Dependencies, configuration and research notes

Install with `npm ci`; run `npm test`, `npm run test:reliability`, `npm run build`, and `npm run test:integration`. Node 24 is the tested command-line runtime. Electron remains 45.8.2. Dependency overrides update affected transitive packages and remove unsupported React peer declarations in the older diagram-editor tabs dependency. Diagram editor load/export and Windows packaging must be rechecked after changes to those overrides. The final SBOM includes development dependencies because application code from them is bundled.

Official sources:

- [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage): synchronous APIs are deprecated; async decryption accepts existing encrypted data. Main now uses async availability/encryption/decryption. The Windows protection boundary is the OS user, not all programs running as that user.
- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security): sandbox, context isolation, denied navigation/permissions and restrictive production response policy.
- [Electron updates](https://www.electronjs.org/docs/latest/tutorial/updates): automatic updates require a selected distribution/feed architecture; portable manual updates remain explicit here.
- [npm SBOM](https://docs.npmjs.com/cli/v11/commands/npm-sbom/): generate CycloneDX dependency inventory without omitting bundled development packages.
- [GitHub secure workflow guidance](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions): read-only default permissions and pinned action revisions. The included workflow has not been executed on a hosted GitHub runner.

Environment variables: signing credentials are read only by electron-builder through `CSC_LINK` and `CSC_KEY_PASSWORD`; CI uses environment-scoped secrets. `WINDOWS_SIGNER_THUMBPRINT` is a trusted publisher configuration value for verification, not a secret. No credentials are checked into configuration. Test-only profile variables are not a production workspace-selection API.

## Security threat model and contracts

| Threat | Implemented control | Residual requirement |
|---|---|---|
| Untrusted renderer invoking native operations | Explicit IPC surface and sender/main-frame checks; sandbox and context isolation | Independent review of the packaged application |
| Source or external evidence causing host execution | Static parsing; reviewed tool allowlist; Docker-only migration execution | Approve each provider/server and target environment |
| Prompt injection in research/RAG | External text remains untrusted evidence; bounded calls, citations, explicit sharing and human approval before edits | Evaluate representative adversarial content with the selected model/provider |
| Credential disclosure or stale credential revival | OS-encrypted metadata; hydration omits vault; session-only replacements remove persisted tokens; redacted audit events | OS account compromise remains outside this protection boundary |
| Power loss, damaged metadata or interrupted apply | Ordered commits, fsync, checkpoint recovery preserving damaged bytes; interrupted-operation journal | Full offline backup and same-account restore; partial applies require inspection/new proposal |
| Untrusted release replacement | Signing-required production config and Authenticode/publisher/version verification script | Supply a real publisher certificate and verify the final signed binary |

MCP contracts use bounded transport, approved origins, per-call approval, schema discovery and tool restrictions. The ten adapters are configurable integration contracts, not ten verified customer accounts. Microsoft Learn anonymous discovery, official documentation search and article fetch were checked live for this release. Provider credentials, paid quotas, live SSE/HTTP deployments and output permissions still need per-provider acceptance. Rate limits include three concurrent external operations, bounded search fan-out and transport timeouts. Do not automatically retry billable calls. Migration apply is intentionally not idempotent: overlapping operations are rejected, interrupted partial applies require a new reviewed proposal, and the source repository stays unchanged.

## Data governance, observability and disaster recovery

Encrypted metadata may include a persisted credential vault. Source snapshots, isolated Git branches and browser artifacts remain local files and require OS filesystem access controls. Diagnostic exports contain counts and storage health, not source, tokens or absolute paths. Audit log retention is configurable and capped at 10,000 events. Retention of metadata does not prove deletion of every source/artifact file on disk; review storage during maintenance.

The UI shows checkpoint/recovery health. Failed persistence is reported before successful IPC completion. Shutdown waits for queued writes; a forced process kill can still lose the newest uncommitted change. The previous checkpoint is not a complete disaster-recovery backup. Use the offline backup/restore script and an access-controlled backup destination. No RPO/RTO promise is made without customer evidence. Recovery and incident steps are in `operations-runbook.md`.

## Implementation phases and evaluation

1. Local hardening: dependency remediation, asynchronous encrypted storage, recovery, migration exclusion and stale baseline evidence protection.
2. Reproducible verification: unit/contract regressions, real desktop integration, bounded workload, backup/restore rejection tests, SBOM and signed-release verification controls.
3. Environment acceptance: independent review, representative migration and database reconciliation, realistic load, actual rollback/restore and required-provider contracts.
4. Publisher release: protected CI environment, completed source-bound acceptance reports, real code signing and final signature verification. Publishing is a separate owner-controlled action.

Tests include deterministic recovery/failure injection, schema-forward compatibility, credential removal, migration-operation exclusion, source-bound release gates, existing RAG golden cases and browser workflows. The synthetic reliability test repeatedly scans 1,500 files across 50 features and persists/reloads 100 audit events. It has explicit time/memory budgets; it does not establish enterprise repository capacity or a production SLO.

## Acceptance criteria and open release gates

| Gate | Current disposition |
|---|---|
| Known dependency advisories | Latest local audit reports zero; repeat immediately before release |
| Storage corruption/restart handling | Automated recovery and persistence tests; full workspace backup/restore tested with a controlled fixture |
| Desktop workflows and renderer boundary | Native integration, responsive checks and untrusted-sender rejection |
| Synthetic scale/resource test | Recorded in `evidence/reliability.json`; representative workload still required |
| Microsoft MCP | Live discovery/search/fetch recorded; no paid-provider credentials used |
| Independent application security review | Open: needs a reviewer and packaged-app report |
| Representative migration/database reconciliation | Open: needs approved source/target systems, data and contracts |
| Realistic load and operational rollback/restore | Open: needs representative environments and owner measurements |
| Required paid/self-hosted provider contracts | Open: needs configured accounts/endpoints and approved quota usage |
| Signed production executable | Open: needs publisher certificate; delivered pilot remains unsigned |

`release-approvals.json` deliberately records the external gates as Untested. `npm run release:gate` rejects missing, stale or changed evidence and binds reviews to the application source/dependency lock. These are completeness controls, not a substitute for reviewer independence. The production package command also requires code signing; neither control is used to relabel this pilot as production ready.
