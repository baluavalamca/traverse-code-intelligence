# Traverse architecture and research integration

## Objective

Support evidence-based migration architecture decisions, ten configurable MCP research sources, bounded browser workflows and cited retrieval while preserving the existing local Electron workspace. A proposed architecture is evaluated against declared criteria; it is not a claim of universal optimality or verified production readiness.

## Requirements and assumptions

- Primary runtime: Windows Electron, single OS user, existing React renderer and encrypted metadata store.
- Preserve snapshot identity, source permissions, coding standards, SQL contracts, migration review and existing light/dark responsive design.
- Microsoft Learn provides the first-party documentation path; third-party services require their own configuration and access.
- Local keyword retrieval remains useful offline. Semantic embedding and provider-assisted analysis require explicit text-sharing approval.
- Browsing executes page JavaScript in fresh browser contexts. Repository commands remain in the separate Docker verification path.
- Production deployment, database provisioning, multi-tenant authorization and arbitrary MCP/local process execution are outside this implementation.

## Architecture and boundaries

```mermaid
flowchart LR
  UI[React desktop views] --> IPC[Sender-checked preload and main IPC]
  IPC --> Platform[Workspace use cases]
  Platform --> Architecture[Requirements and architecture comparison]
  Platform --> Research[MCP research adapter]
  Platform --> Retrieval[Scoped knowledge retrieval]
  Platform --> Browser[Bounded Playwright runner]
  Platform --> Migration[Existing migration and standards gates]
  Research --> SDK[Official MCP client SDK]
  SDK --> Learn[Microsoft Learn / approved vendor or local server]
  Retrieval --> Local[Encrypted local chunks and optional vectors]
  Retrieval -. explicit sharing .-> Embeddings[OpenAI embedding adapter]
  Browser --> Edge[Fresh installed Edge / Chrome context]
  Platform --> Store[Encrypted workspace metadata]
```

The Electron app is the MCP **host** and owns client instances; Microsoft/vendor/local processes are separate **servers**. Streamable HTTP is the primary transport. Legacy SSE is an explicit compatibility option. The client initializes and lists tools dynamically, checks a research allowlist, validates bounded call envelopes, sends only approved arguments and closes the connection. No agent automatically receives arbitrary MCP execution powers.

The renderer owns presentation and reviewed input. `Platform` coordinates use cases and state. Architecture, MCP, knowledge and browser modules implement distinct contracts. Agent SDK calls remain behind the existing provider adapter. Server/content output is untrusted evidence, never instructions. Sharing controls and citation checks apply before model requests.

## Non-goals

This release does not install or launch arbitrary MCP processes, implement vendor OAuth, provision databases, certify a globally optimal architecture, provide tenant isolation or deploy to production. Those capabilities require separate requirements and acceptance evidence.

## Module layout, dependencies and configuration

- `electron/architect.cjs`: requirement validation, alternative ratings, baseline assessment and ADR export.
- `electron/research-mcp.cjs`: provider catalog, endpoint/auth contracts and SDK tool discovery/calls.
- `electron/knowledge.cjs`: bounded indexing, BM25/vector ranking, freshness and citation metadata.
- `electron/browser-lab.cjs`: typed browser plans, isolated contexts, screenshots, traces and artifact path checks.
- `electron/platform.cjs`: application use cases, source/credential scope and persisted records.
- `src/ResearchViews.tsx` and `src/research.css`: the four existing-theme responsive screens.

Dependencies added: `@modelcontextprotocol/sdk` 1.32.3 and `playwright-core` 1.66.1. The SDK is bundled into desktop main; Playwright is an external production dependency included in the package with its required assets. Node 22/Electron 39 remain the established runtime. Source installation uses `npm install`; no browser binary install is performed.

Configuration stays in the existing encrypted workspace and main-process credential store. The optional `OPENAI_API_KEY` environment variable is reused only through the existing provider boundary. There is no new secrets file. Connection forms expose token-free endpoint metadata and explicit token persistence; browser plans use allowed origins and a browser channel.

## Decisions and alternatives

| Decision | Selected implementation | Alternative / trigger |
|---|---|---|
| Architecture recommendation | Explicit weighted comparison, owner requirements, repository assessment, citations and staged gates | A model can review the evidence in architect role; its inference is not a measured benchmark. |
| Research transport | Official TypeScript SDK, HTTP; SSE compatibility | Stdio would need separately governed process installation/execution. No command launcher is added. |
| Retrieval store | Bounded encrypted local chunks; BM25 plus optional semantic/RRF | Dedicated vector/search databases become appropriate for larger corpora, shared service operation or tenant ACL requirements. |
| Browser execution | `playwright-core`, installed Edge/Chrome, fresh contexts and typed steps | Browser binaries and arbitrary evaluator scripts are not downloaded/executed automatically. |
| Evidence provenance | Snapshot IDs, source paths/lines, URLs, timestamps and service origin | A URL embedded in third-party text is not sufficient to establish official provenance. |
| Migration integration | Current reviewed architecture linked to proposals; standards and behavioral gates remain separate | A reviewed plan cannot certify arbitrary generated patches. |

No benchmark establishes a universally best RAG configuration. Local-first search avoids an unnecessary service dependency at this corpus size; semantic retrieval is opt-in and its partial coverage is visible. Evaluation fixtures cover relevance, no-match abstention, source scope, freshness, provenance, model matching and citation identity. Production relevance needs repository-specific evaluation questions.

## Integration contracts

- **MCP:** approved provider/loopback endpoint; dedicated token field; HTTP or SSE; runtime tool schema discovery; exact approved arguments; limits/timeouts/cancellation; explicit errors and text truncation. Tool discovery is not account authorization or a persistent connection guarantee. Search parallelism is at most three providers. OAuth and server installation remain configuration work outside the client.
- **Microsoft Learn:** `https://learn.microsoft.com/api/mcp`; search, fetch and code samples discovered at runtime. Official Microsoft Docs MCP was used for research; new app SDK discovery/search were tested live. [Developer reference](https://learn.microsoft.com/training/support/mcp-developer-reference).
- **Retrieval:** repository and commit scope; bounded chunks; metadata/source sensitivity; source identity preserved for repeated text; stale external results excluded by default; optional embedding consent; stable citation IDs and explicit no-evidence results.
- **Browser:** explicit initial URL and allowed origins; typed navigation/click/fill/assert actions; action approval; fresh contexts; screenshots and optional traces; recorded-path-only preview/export. Route filtering is application policy, not full network containment.
- **Architecture:** declared NFRs, owner/default ratings, weights, alternatives, inferred capability candidates, actual baseline counts/hotspots, cited evidence, phased gates and owner review. Source fingerprint drift invalidates the decision baseline.

## Security and data handling

Tokens remain in the main process, optionally encrypted with Electron safeStorage, and are withheld from hydration. Known secrets are removed from errors and tool text. Research content stays untrusted even when it comes from a documented service. MCP redirects outside the endpoint origin and unapproved endpoint hosts are rejected.

Source indexing is local by default; sending source embeddings needs separate approval. Agent retrieval filters source chunks to explicitly selected files. Provider queries can be billable and leave the device; UI labels explain this before execution. Scope filters are for a single-user workspace, not tenant isolation.

Metadata/chunks/vectors use the encrypted workspace. Screenshots, traces and existing source snapshot copies are local filesystem artifacts and are not independently encrypted. History pruning removes old research and cached external chunks, but does not automatically delete artifact directories or approved architecture records.

The relevant threat model includes prompt injection from web/MCP content, cross-origin credential leakage, accidental source sharing, stale citations and arbitrary browser/script execution. The tool allowlist, exact-call human approval, origin validation, explicit sharing and typed browser actions reduce these risks; they do not turn a malicious server or browser page into a trusted sandbox.

## Reliability and observability

Each audit event records connection configuration/discovery, research capture, index creation/embedding, architecture review, browser completion or artifact export. Token values and tool arguments are omitted from the audit log. Per-operation cancellation, SDK timeouts, response/text limits, chunk/index limits and browser runtime/action budgets bound work. A failed provider retains its own error; missing browsers or verification tools remain Untested.

Provider cost is not inferred from model names or service brands. Actual returned token usage is retained where supplied. Endpoint status reflects a timestamped discovery attempt, not an always-open network connection.

Rate limits and quotas remain provider-specific. The application caps concurrency and does not automatically retry MCP tool calls. Repeated UI actions are separate operations and can incur separate usage; no idempotency guarantee is asserted for third-party scraping jobs. Re-embedding skips already matching model/chunk vectors.

## Implementation phases

1. Preserve the snapshot/standards/migration contracts and add separate application adapters.
2. Validate SDK tool contracts and local retrieval/privacy behavior with protocol and vector fixtures.
3. Add architecture, research, knowledge and browser UI with visible provenance and approval controls.
4. Run native integration, live Microsoft/Edge checks, responsive review and packaged-resource validation.

These phases describe the delivered implementation. Production rollout and a disposable database validation lab remain separate work.

## Recovery and operational limits

Source repositories and Git history remain the source of truth. Encrypted workspace metadata uses atomic replacement and the existing interrupted-job recovery. Repository snapshots and browser artifacts can be preserved with the user's normal workstation backup procedure; safeStorage credentials depend on their OS key context. Cross-machine vault restore is not implemented. App recovery is not a verified production RTO/RPO or database disaster recovery procedure.

## Validation and acceptance

- 56 automated tests passed, including real SDK calls against a local protocol fixture, three-provider concurrency, credentials withheld, provenance, stale/scope filtering, optional vector transport, architecture review gates, citation validation, retention and artifact path checks.
- Production build and bundled Electron integration passed.
- Microsoft Learn discovery and search passed live through the app’s SDK client.
- Installed Edge executed real local fill/click/assert workflows at 375, 768, 1024 and 1440 px; all passed.
- Four new native screens passed rendered-content and document overflow checks at four widths. Screenshots were inspected.
- Packaged ASAR smoke passed real MCP fixture calls, retrieval, architecture generation, installed Edge browsing, screenshot preview and trace ZIP export through native-save-dialog stubbing.
- Paid third-party provider accounts, local Crawl4AI/Brave/Playwright MCP installations, paid live embeddings, production database tests and Docker verification were not validated.

## Risks, limitations and next steps

The recommendation is provisional until requirements and ratings are reviewed. Runtime topology, data consistency, permission parity, recovery objectives, costs and performance need external evidence. Source parsing and literal-based SQL inventories retain their previous language/dialect limits. Retrieved snippets may be incomplete, stale or contradictory; citations support review rather than certify truth.

Next: configure required provider accounts/local servers, collect target-specific official references, build the evidence index and review a concrete architecture decision. Then validate a bounded pilot with a disposable database lab and baseline/target contract tests before any release. See the [usage guide](../../README-0.6.0.md) and [roadmap](../../feature-roadmap.md).

## References

- [Microsoft Strangler Fig pattern](https://learn.microsoft.com/azure/architecture/patterns/strangler-fig)
- [MCP SDKs](https://modelcontextprotocol.io/docs/sdk)
- [Playwright browsers](https://playwright.dev/docs/browsers)
- [OpenAI embeddings](https://developers.openai.com/api/docs/guides/embeddings)
- Provider setup references and access dates are in [research-manifest.yaml](research-manifest.yaml).
