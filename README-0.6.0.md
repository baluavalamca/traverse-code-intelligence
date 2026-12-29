# Traverse 0.6.0 — architecture, research, retrieval and browser testing

Launch `release/v0.6.0/Traverse 0.6.0.exe` (unsigned Windows portable build). Development remains `npm install`, `npm test`, `npm run build`, `npm run desktop`. The [0.5 guide](README-0.5.0.md) covers SQL/design checks; earlier guides describe the existing repository and migration workflows.

## Recommended workflow

1. **Analyze repository**, then review **Coding standards** and run feature analysis.
2. In **Research & MCP**, connect Microsoft Learn or configure another research source. Discover tools, review the current schema and approve the exact call. Alternatively send a question to 1–3 enabled search providers concurrently. Captured results become local evidence with provenance.
3. In **Knowledge search**, build a metadata/research index. Source-code indexing is optional and local. Search offline with BM25; inspect citations and freshness. Rebuild after collecting new evidence.
4. In **Architecture studio**, state the goal, target, availability, workload, recovery, data/team and delivery constraints. Review weights/ratings, compare retain-and-harden, incremental modernization, strangler and replatform options. Inspect repository-specific capabilities, SQL contracts and hotspots, then export the ADR and record an owner review.
5. **Agent desk → architect** can review selected evidence and propose code changes. Enable indexed retrieval when useful. Existing metadata/source-sharing approvals still apply; retrieved source chunks are restricted to the explicitly selected files.
6. Subsequent **Migration execution** proposals link the current architecture decision. Its owner review and the existing standards gates must pass before application. Architecture review does not certify that a patch implements the design or passes behavioral/data tests.
7. Use **Browser lab** against an approved running application or public page. Select allowed origins, review typed steps, approve click/fill actions and run desktop/mobile checks. Export screenshots and optional trace ZIP files. Page text enters the knowledge corpus only after **Capture page text as evidence** and an index rebuild.

## Architecture decision behavior

The application makes a provisional recommendation for stated criteria; it does not assert one universally best architecture. Six owner-adjustable weights and reviewable 1–5 ratings produce a transparent comparison. Default ratings are labeled assumptions. Source folder names are capability candidates, not confirmed business domains. Repository dependency/SQL/hotspot facts remain separate from proposed responsibilities, NFR assumptions and external acceptance gates.

The ADR records requirements, alternatives, assumptions, baseline facts, citations, staged deliverables, rollback/parity gates and owner rationale. Costs, capacity gains, engine compatibility and recovery compliance require measured evidence. The architect model role has no execution tools and must use validated evidence IDs. Missing evidence remains an explicit gap.

## Ten configurable MCP research connectors

This is a requirement-fit shortlist, not an independently benchmarked global top ten. All use the official MCP SDK with runtime tool discovery. HTTP is primary; legacy SSE is available for compatible servers. Only Microsoft Learn is enabled by default, and no connection runs until requested.

| Connector | Default endpoint | Setup / scope |
|---|---|---|
| Microsoft Learn | `https://learn.microsoft.com/api/mcp` | No token; official search, article fetch and code samples. |
| Firecrawl | `https://mcp.firecrawl.dev/v2/mcp` | Bearer API key; vendor also documents keyless/account endpoints. |
| Bright Data | `https://mcp.brightdata.com/mcp` | Dedicated token field with vendor query-token mode; token is appended only in main-process transport. |
| Apify | `https://mcp.apify.com` | Account token; research-shaped tools only. Arbitrary Actor execution is outside this client’s allowlist. |
| Exa | `https://mcp.exa.ai/mcp` | Optional `x-api-key`; region/account requirements vary. Agent execution tools are excluded. |
| Tavily | `https://mcp.tavily.com/mcp/` | Bearer token; actual tools/limits depend on account. |
| Brave Search | `http://127.0.0.1:8080/mcp` | Start/configure the official HTTP server separately; its upstream API key belongs in that server. |
| Jina AI | `https://mcp.jina.ai/v1` | Bearer token; reader/search tool support discovered dynamically. |
| Crawl4AI | `http://127.0.0.1:11235/mcp/sse` | Separately running local server, documented SSE transport. |
| Playwright MCP | `http://127.0.0.1:8931/mcp` | Separately running isolated Playwright MCP server. Direct browser tests are also built in. |

Configure vendor-approved HTTPS hosts or an explicitly selected loopback server. Tokens belong in the password field, not pasted into URLs. Tokens can be session-only or OS-encrypted; **Remove token** clears either form. Discovery records the last check; connections are created and closed per operation. A configured adapter is not a verified account connection.

Tools are discovered on every connection and checked against a research allowlist. Arbitrary code/shell execution, payments, uploads, agent runs and autonomous browser interactions are excluded. Manual calls expose exact arguments and the current schema. Parallel search automates only simple query contracts; other schemas require the manual form. A failed or unconfigured provider is never reported as successful. OAuth sign-in, local server installation and vendor subscriptions are not automated.

Budget: up to 3 concurrent operations; 120 discovered tools across bounded pages; 1.5 MB transport responses; 80,000 returned text characters per call; 250 saved research records. SDK initialization/tool timeouts and cancellation apply. Secrets are withheld from hydration and known credentials are removed from tool results/errors. External text remains untrusted evidence. An official-looking URL alone does not promote third-party content to official provenance; Microsoft’s verified service origin is distinguished from custom/local connectors.

## Retrieval and RAG

- Default: **local BM25 keyword retrieval**, snapshot/repository filters, provenance, deduplication by source, freshness filtering and a 12,000-character result budget. No network or model is required for local search.
- Optional: OpenAI `text-embedding-3-small` or `text-embedding-3-large`, 256 dimensions, cosine ranking combined with BM25 using reciprocal-rank fusion. This mode is labeled hybrid only when matching vectors participate.
- Explicit approval is required before indexed metadata/research or search queries go to the embedding provider. A separate checkbox permits source-code chunks. Existing OpenAI environment/credential settings are reused without revealing their values. Provider billing may apply.
- Index limits: 1,000 chunks; approximately 1,800 characters with overlap. Optional source indexing reads up to 120 regular nonsensitive files / 1.5 MB, at most 100 KB each. Gaps stay visible. Embeddings process up to 32 chunks per approved batch; coverage and remaining work are shown.
- Rebuilding replaces chunks and their vectors. External evidence older than 30 days is excluded by default; stale inclusion is explicit. Retention pruning removes old research records and their cached external chunks. Source snapshots and approved architecture decisions remain separate.
- Agent retrieval validates citation IDs and source-file sharing scope. Search results are evidence, not automatically generated answers. No claim of universal retrieval quality or production benchmark performance is made; test relevance and citation support against your own repository questions.

The bounded encrypted local store fits this single-user desktop workflow. This is not a deployed multi-tenant RAG service or a large-scale vector database. Embedding transport and hybrid ranking have fixture coverage; no paid live embedding call was made during validation.

## Playwright testing and browsing

The packaged app includes `playwright-core` and uses an installed Microsoft Edge or Google Chrome channel. Browser binaries are not downloaded automatically. Each viewport gets a fresh context, with no signed-in profile reuse. Available actions: `goto`, `click`, `fill`, `expectText`, `expectURL`, using accessible role/name or an explicit selector. Arbitrary evaluator code is not accepted.

Choose 375, 768, 1024 and 1440 px responsive runs, or one desktop viewport. Results retain assertions, meaningful-content and horizontal-overflow checks, console/runtime errors, blocked origins, screenshots and optional traces. Missing browsers are **Untested**. The runtime and action budgets are bounded. Page JavaScript does execute as part of browsing; application route filtering is not a complete network sandbox. Use appropriate test environments and data for interaction steps.

The browser does not start repository servers, install dependencies or run repository test scripts on the host. Existing Docker verification remains separate. Screenshots/traces can be exported through native save dialogs; previews are restricted to recorded screenshot files. Traces can contain page content. Artifact files are local filesystem files and are not independently encrypted. Metadata/history retention does not delete artifact directories automatically.

## Validation and remaining configuration

Run `npm test`, `npm run build`, and `$env:TRAVERSE_USE_BUNDLE='1'; npm run test:integration` in PowerShell. Integration uses temporary repositories, a fixture MCP service and a real installed Edge browser. It exercises the actual bundled main/preload/renderer, research discovery/calls, indexing/search, architecture creation/review/export, browser workflows and four-screen responsive layouts. It does not call a paid model.

Microsoft Learn discovery and search were additionally tested live through the new SDK client. Other providers require accounts or local services and were not live-validated. Real Edge fill/click/assert workflows passed at four widths. Production database tests and Docker verification remain unavailable in this environment. No production rollout is automated.

Research sources and decisions are recorded in [the research manifest](docs/research/research-manifest.yaml) and [integration design notes](docs/research/architecture-research.md). [The final review](final-review-0.6.0.md) distinguishes live, fixture and unavailable checks. The [feature roadmap](feature-roadmap.md) remains a proposal list; this release does not close unrelated earlier platform gaps.
