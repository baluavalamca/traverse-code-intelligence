# Final review — SQL, design and reuse

## Requirement and implementation

The requested SQL inventory, standards checks, design/reuse review and migration integration are implemented as bounded, evidence-based static checks. The existing Claude-inspired light/dark themes and responsive shell are reused. The later request for researched feature suggestions is addressed separately in [the roadmap](feature-roadmap.md); proposed capabilities are not presented as implemented.

Assumptions: snapshots remain the review baseline; SQL literal values need not be displayed to inventory objects/queries; repository policy decides candidate severities; no production database access or automatic deployment is implied. Original source folders remain unchanged during migration application.

## Changed files

- `electron/sql-audit.cjs`: comment/literal-aware SQL tokenization, declaration catalog, inline-string inventory, supported parser status, SQL checks, reference metadata and duplicate-query groups.
- `electron/design-audit.cjs`: JS/TS responsibility/coupling thresholds, relative import cycles, configured forbidden dependencies, UI persistence calls and duplicate-implementation candidates.
- `electron/standards.cjs`: SQL/design policy, SQLFluff configuration discovery, expanded coverage/fingerprints, combined reports and database object contract comparison.
- `electron/migrations.cjs`, `electron/platform.cjs`: SQL/design policy supplied to agent proposals; extended protected verification scripts; SQL lint/test and architecture command categories. Existing proposal/application/sign-off standards checks apply to the expanded audit.
- `electron/analyzer.cjs`: additional SQL script extensions can be selected as feature/agent source files.
- `src/SQLDesignView.tsx`, `src/StandardsView.tsx`, `src/standards.css`, `src/PlatformViews.tsx`: searchable typed catalog, paginated evidence cards, design/reuse tab, keyboard tab controls, migration verification actions and inherited responsive styling.
- `electron/sql-design.test.cjs`, `electron/integration.cjs`: SQL/design regression coverage and real bundled desktop catalog/report/filter/reuse tests.
- `examples/standards.json`, `README-0.5.0.md`, `README.md`, `feature-roadmap.md`: usage, team policy, limits and researched proposals.
- `package.json`, `package-lock.json`: version 0.5.0; no new dependency is needed for this release.

## Validation

| Check | Observed result |
|---|---|
| Tests | **43 passed**, zero failures. SQL tests cover quoted objects, comments/strings, CREATE OR ALTER, PostgreSQL bodies, outer write predicates, credential withholding, loop/dynamic queries, SQLFluff dialect, duplicate SQL/code, import cycles, architecture boundaries, ambiguous/mutable query inputs, unresolved-only SQL verification requirements, contract changes and isolated SQL application. |
| Build | TypeScript and Vite passed; main/worker/preload bundles generated. Existing upstream directive/chunk-size warnings remain. |
| Bundled Electron bridge | Temporary repository produced 4 database objects, 4 SQL/query units and 1 reuse group. Snapshot audit, rescan, persistence and expanded report bridge passed. |
| Interaction | Type filter reduced the catalog from 8 cards to the single procedure; reset restored it. Design/reuse tab showed its reuse group. Main findings filter continued working. |
| Themes | Light/dark rendered; computed dark workspace surface matched the dark token. Test CSS disabled transitions to avoid recording intermediate theme frames. |
| Responsive | 375, 768, 1024 and 1440 window widths passed no document horizontal overflow checks. SQL panel/catalog screenshots inspected. Narrow evidence cards wrap paths and use a single column. |
| Desktop isolation | Native renderer bridge present; `require` unavailable. Test data and browser profiles are temporary and isolated. |
| Packaged SQL audit | Release ASAR version 0.5.0 loaded and analyzed a real temporary SQL script, returning `dbo.ids`, one query unit and explicit Untested SQL lint/test checks. Renderer Node access remained unavailable. |
| Actual database validation | **Untested**. Docker/database tooling is unavailable here. No routine compilation, production schema compatibility, permission parity, runtime SQL safety, execution-plan improvement or database rollback success is claimed. |

The existing frontend testing skill and React performance guidance were used. The Browser plugin/skill is absent; available native Electron integration validates the real main/preload/renderer, and screenshots provide visual evidence. Native capture timing can lag scroll changes, so catalog scroll positioning is also asserted from DOM bounds. Evidence: `sql-375-preview.png`, `sql-1440-preview.png`, `sql-catalog-mobile-preview.png`, `design-mobile-preview.png`, `standards-dark-preview.png`.

## Review findings addressed

- Avoided double-counting `CREATE OR ALTER` declarations.
- Checked outer write predicates so a subquery's WHERE does not conceal an unbounded outer UPDATE/DELETE.
- Kept COUNT(*) and multiplication separate from wildcard projection findings.
- Retained explicit lexical-only status for unsupported routines/dialects and unresolved host dataflow.
- Scoped NOCOUNT review per procedure and only to an explicit SQL Server dialect.
- Withheld literal credential/query values from audit metadata and reports.
- Preserved numeric signature/type widths in contract fingerprints while normalizing literals only for similarity candidates.
- Kept ambiguous/shadowed and mutable query bindings unresolved instead of assigning a misleading call target.
- Required separately reviewed configuration baselines when tool scripts or policy change.
- Required SQL lint/test evidence even when a repository's database-call inputs are entirely unresolved at static analysis time.

## Limits and usage

Use **Analyze repository → Coding standards → SQL catalog / Design & reuse**. Review evidence and export the report. Configure `.traverse/standards.json` in the source repository when needed, then regenerate proposals. An old snapshot requires rescan; an old proposal should be regenerated against the expanded policy.

This is not a complete multi-language analyzer or SQLFluff replacement. Six additional host languages have lexical string extraction only. SQL routines can remain lexical-only. Query builders, aliases and runtime behavior require real tools. Pattern-like names and matching bodies do not establish safe abstraction. Contract fingerprints are conservative header/projection checks, not a complete database API checker. Default new-warning/error gates protect migration review; existing warnings remain visible debt.

Next, prepare a disposable database validation environment and actual `lint:sql`, `test:sql`, `test:architecture` scripts. Follow the researched roadmap with a database migration lab and change-impact explorer. Broader unimplemented requirements documented in prior reviews remain open. The Windows portable app is unsigned and retains the default Electron icon.
