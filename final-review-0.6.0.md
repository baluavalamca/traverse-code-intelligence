# Final review — architecture, MCP research, retrieval and Playwright

## Summary and requirement alignment

Traverse now provides a principal architect workflow with requirements, repository assessment, explicit alternative ratings, citations, staged migration gates and owner review. It adds ten configurable MCP research adapters, Microsoft Learn documentation support, local keyword/optional semantic retrieval and bounded Playwright browsing/testing. The new pages reuse the established light/dark tokens, responsive shell, labeled forms and evidence cards.

The recommendation is provisional for the stated criteria. It does not certify a universally best architecture, a production migration, runtime equivalence or a globally best retrieval configuration. Provider accounts/local servers and production validation remain explicit configuration or acceptance work.

## Files changed

| Area | Files and behavior |
|---|---|
| Architecture | `electron/architect.cjs`: validated requirements/weights/ratings, four alternatives, actual dependency/SQL/hotspot assessment, source-folder capability candidates, phased gates, ADR export. |
| MCP | `electron/research-mcp.cjs`: documented ten-source catalog, official SDK client, HTTP/SSE, dynamic tool discovery, exact approved calls, bounded responses, endpoint/auth checks and research allowlist. |
| Retrieval | `electron/knowledge.cjs`: source-preserving chunks, local BM25, optional vectors/cosine/RRF, snapshot/freshness/sharing filters, no-evidence results and citation identifiers. |
| Browser | `electron/browser-lab.cjs`: installed Edge/Chrome, fresh contexts, typed actions, explicit origins/interactions, screenshots, optional trace finalization and recorded-path-only artifact access. |
| Application integration | `electron/platform.cjs`, `electron/main.cjs`, `electron/preload.cjs`, `electron/store.cjs`, `electron/agents.cjs`: persisted workflows, sender-checked IPC, credentials withheld, architecture linkage/review, indexed evidence in architect role and retention pruning of cached external text. |
| UI | `src/ResearchViews.tsx`, `src/research.css`, `src/main.tsx`, `src/PlatformViews.tsx`: Architecture studio, Research & MCP, Knowledge search and Browser lab; provider configuration, schemas, comparisons, evidence/results, export, cancellation, result navigation and accessible status feedback. |
| Build/tests | `electron/build-desktop.cjs`, `package.json`, `package-lock.json`, `electron/research.test.cjs`, `electron/research-fixtures.cjs`, `electron/integration.cjs`: SDK bundling, packaged Playwright production assets, version 0.6.0, contract/regression/native checks. |
| Guides | `README-0.6.0.md`, `README.md`, `docs/research/architecture-research.md`, `docs/research/research-manifest.yaml`, this review. |

## Environment and validation

Windows; Electron 39.8.10; Node 22 desktop target; MCP SDK 1.32.3; Playwright core 1.66.1; installed Microsoft Edge. Browser plugin/skill is absent. The existing native Electron integration validates the real main/preload/renderer; the product's real Playwright runner validates browser workflows. No paid model call is included in the test suite.

| Check | Result / evidence |
|---|---|
| Automated tests | **56 passed**, zero failures. Existing inventory, snapshots, standards, SQL/design, workers and migration tests remain passing. New cases cover SDK discovery/auth, allowlists, concurrency, provenance, retrieval scope/freshness, optional vector contracts, architecture review, citation IDs, missing browser, retention and artifact access. |
| Build | TypeScript and Vite passed; main/worker/preload bundles generated. Existing upstream directive/chunk-size warnings remain. |
| Real Microsoft MCP | New SDK client discovered `microsoft_docs_search`, `microsoft_docs_fetch`, `microsoft_code_sample_search`; a live search returned 10 results. Official Microsoft Docs MCP search/fetch also supplied architecture/reference research. |
| MCP fixture integration | Real SDK against a local protocol fixture: dynamic schemas and exact calls worked; three providers searched concurrently; known token values remained absent from hydrated state and returned results. This is not a live account test for those vendors. |
| Real Playwright | Installed Edge performed fill → click → text assertion at exact 375, 768, 1024 and 1440 browser viewports; all passed without observed console/runtime errors. |
| Native IPC | Catalog count 10; fixture tools 2; retrieved evidence 2 hits; architecture alternatives 4; ADR generation/review; browser four-viewports pass; PNG preview returned; fixture secret absent. |
| Rendered interaction | Architecture form submission created a decision and navigated to the result. Knowledge form submission returned visible evidence. Existing SQL catalog/filter/reuse interactions continued passing. |
| Responsive | Four new native screens passed rendered-content and document-overflow checks at 375, 768, 1024 and 1440 window widths. Browser content viewports were separately exact via Playwright. |
| Themes | Native dark surfaces and all four new light surfaces checked; screenshots inspected. Existing Claude-inspired typography, spacing and component tokens retained. |
| Page identity / blank page / overlay | Correct Traverse title, meaningful expected panels, successful state updates and no observed framework/error overlay. |
| Packaged ASAR | MCP fixture discovery/call, retrieval, architecture generation and real installed Edge ran from packaged resources. PNG preview and trace ZIP export passed. Renderer `require` remained unavailable. |
| Documentation | Architecture blueprint validator passed in strict mode; research manifest records official sources and access dates. |

## Interaction loop and evidence

The flow under test is: pinned repository → research connection/tool discovery/call → evidence index/search → architecture comparison/review/export → isolated browser workflow → screenshot/trace artifact.

Native integration also exercises the actual form paths for architecture creation and knowledge retrieval, then checks screen layout at four window widths. Test metadata and browser profiles are temporary and separate from normal user preferences. The local protocol fixture is labeled as fixture evidence; the live Microsoft test is reported separately.

Screenshots: `architecture-1440-preview.png`, `architecture-375-preview.png`, `research-375-preview.png`, `knowledge-1440-preview.png`, `browserlab-375-preview.png`, and the corresponding `*-light-preview.png` files. Native screenshot capture can lag scroll frames; DOM bounds and actual rendered-state assertions supplement image evidence. Product screenshots/trace ZIPs can be saved through native dialogs.

Commands: `npm test`, `npm run build`, `$env:TRAVERSE_USE_BUNDLE='1'; npm run test:integration`, versioned portable packaging, packaged-resource smoke harness, and `validate_blueprint.py docs/research/architecture-research.md --strict`.

## Review findings resolved

- Kept research discovery separate from account configuration and live connection evidence.
- Used the official MCP client with tool discovery rather than fragile copied schemas or direct non-MCP endpoint assumptions.
- Withheld credentials from tool metadata/errors/results and hydrated UI state; query-token auth remains main-process-only.
- Prevented a third-party result from becoming official merely by naming an official URL.
- Preserved provenance for identical code/text from different source locations.
- Removed cached external chunks when their source research is pruned.
- Kept source indexing, source embedding and source-to-agent sharing as separate explicit decisions.
- Validated retrieval citation identifiers; invented IDs are rejected. Identifier validity does not establish claim entailment.
- Linked current architecture decisions to subsequent proposals and required owner review before linked application.
- Returned Untested for missing browsers; finalized traces only when the artifact exists and fits its budget; restricted preview/export to recorded artifacts.
- Added result navigation and status feedback so successful submissions visibly lead to their output.

## Assumptions, limitations and next step

This remains a single-user local app. The architecture alternatives and default ratings are explicit assumptions, not measured cost/performance. Source parsing, SQL dialect coverage, target-stack compatibility and repository graph limitations from prior versions remain. Architecture acceptance does not prove that a generated patch implements every design constraint.

Only Microsoft Learn was live-validated as a remote MCP service. Firecrawl, Bright Data, Apify, Exa, Tavily, Brave, Jina, Crawl4AI and Playwright MCP need their account/key/plan or separately started server configuration. Their adapters use runtime discovery, but are not reported as live account successes. Vendor OAuth and arbitrary local MCP process launching are not implemented.

Semantic embedding transport/ranking have fixture tests and documented API contracts; no paid live embedding or model architecture review was run. Local search works without those services. Retrieval quality and source support require your own evaluation questions; conflicting/version-specific source resolution is not automatic.

Browser lab supports HTTP(S) pages in installed Chromium channels, not arbitrary native desktop apps or a full browser/OS matrix. Page JavaScript executes and route filtering is not a complete network sandbox. The fixture workflow is not a production test suite, complete accessibility audit or security assessment.

Docker/production database verification remains **Untested**. No database provisioning, deployment or production rollback is automated. Screenshots/traces/source snapshots are not independently encrypted; metadata pruning does not automatically delete artifact directories. The portable executable is unsigned and retains the default Electron icon.

Start with **Analyze repository → Research & MCP → Knowledge search → Architecture studio**. Configure the providers you need, collect target-specific official evidence, review a concrete ADR and validate a bounded migration pilot. Use Browser lab for approved web workflows. Next infrastructure priority remains the disposable database migration lab from the roadmap.
