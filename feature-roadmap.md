# Recommended next features for Traverse

These are proposals, not implemented capabilities. Ranking favors stronger migration evidence and practical day-to-day review over additional dashboards. The current app is a single-user, local Electron workbench; existing static checks and diagrams should remain useful offline.

| Order | Feature | Concrete workflow | Acceptance evidence |
|---|---|---|---|
| 1 | Disposable database migration lab | Build baseline and target schemas from reviewed scripts in a throwaway database; compile routines and run approved fixtures. Compare columns, types, nullability, rows, permissions, transactions and errors. | Repeatable baseline/target artifacts and verified rollback rehearsal; no production credentials or data required. |
| 2 | Change-impact explorer | Select a changed table/column/procedure/API and follow evidence-backed relationships to queries, services, UI and tests. Distinguish static matches, inferred links and unresolved dynamic calls. | Each displayed edge has file/line or runtime evidence; impacted contract tests are linked. |
| 3 | Review workspace with policy exceptions | Assign findings, attach rationale and tests, approve or reject individual fixes, expire exceptions and reopen them when fingerprints change. | Every suppression has scope, owner, reason and expiry; policy changes remain separately reviewable. |
| 4 | Schema drift and deployment preview | Compare repository schemas to an explicitly authorized schema-only snapshot; show unexpected drift separately from proposed changes. | Reproducible diffs, capture timestamps, database versions and permission scope; no deployment implied by viewing. |
| 5 | SARIF and SBOM interoperability | Import analyzer results into the evidence view; export portable findings and a versioned dependency inventory. Add license and vulnerability feeds with source/freshness labels. | SARIF schema validation, stable finding fingerprints and CycloneDX inventory validation; remote uploads remain explicit. |
| 6 | Query-plan and performance comparison | Import estimated plans first; opt into executing approved queries on disposable seeded databases. Compare plan shape, rows, reads, runtime and benchmark conditions. | Database version/statistics/data-size recorded; measured results separated from estimates. |
| 7 | Deterministic migration recipe catalog | Versioned recipes for a few supported stacks, with preconditions, dry-run patches, invariant checks and idempotence tests. AI can explain or propose changes; tested recipes perform repeatable edits. | Recipe changes reviewed; running a recipe twice produces no additional edits; no unsupported cross-language rewrite claim. |
| 8 | Incremental analysis and watch mode | Rescan changed files and affected dependencies while retaining commit-bound full baselines. | Same findings as a full rescan on fixtures; coverage gaps and stale results remain visible. |
| 9 | Architecture fitness rules | Team-owned boundaries, dependency directions and contract rules as version-controlled policy; compare drift over time. | Rules cite the architecture decision they enforce, distinguish type/runtime imports, and verify aliases with actual builds. |
| 10 | Offline evidence search and command palette | Search objects, findings, files, diagrams, source citations and prior decisions locally; show provenance with every answer. | Search works offline, honors repository scope and never invents missing evidence. |

## Recommended sequence

First finish and validate the SQL/design audit. Next implement the disposable database lab and change-impact explorer. Follow with a review workspace and incremental analysis. Add drift/tool integrations after adapter boundaries, data handling and licensing are understood.

## UI and content presentation

Reuse the current Claude-inspired light/dark tokens and navigation. Prefer a short summary → filterable evidence → selected detail → proposed change → validation result. Use separate labels for **Detected**, **Inferred**, **Untested**, **Verified**, **Blocked** and **Owner exception**. Keep file/line links next to claims. Provide keyboard navigation, stable loading/error/empty states, accessible focus and contrast. At narrow widths use stacked cards and a detail drawer; avoid squeezing desktop comparison tables. Validate at 375, 768, 1024 and 1440 px.

## Research and integration implications

- [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/current/sql-explain.html) supports structured plans; `ANALYZE` executes the statement and can cause side effects. Default to imported/estimated plans and an explicit disposable execution workflow.
- [Flyway commands](https://documentation.red-gate.com/flyway/reference/commands) distinguish validation, drift checks, change reports and dry runs. Several relevant features require Teams/Enterprise; do not present them as free offline functionality. Use native schema-only exports/diffs where suitable and independently verify each engine's behavior.
- [GitHub SARIF](https://docs.github.com/en/code-security/concepts/code-scanning/sarif-files) provides a common findings format. Local interchange is useful without requiring a GitHub upload; GitHub integration has repository/plan requirements.
- [CycloneDX SBOM](https://cyclonedx.org/capabilities/sbom/) represents components and dependency relationships. An SBOM is inventory, not proof of vulnerability absence or license compliance.
- [SQLFluff configuration](https://docs.sqlfluff.com/en/stable/configuration/) is dialect- and scope-sensitive, with templater behavior. Integrate the actual configured tool rather than claiming the built-in heuristics reproduce all its rules.

Assumptions: Windows Electron remains the primary target; local-first use matters; database access and provider sharing remain explicit; no automatic production rollout is required. No delivery dates or effort estimates are asserted without a scoped adapter/engine selection.
