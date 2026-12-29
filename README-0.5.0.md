# Traverse 0.5.0 — SQL, design and reuse review

Open `release/v0.5.0/Traverse 0.5.0.exe`, the unsigned Windows portable app. Development commands remain `npm install`, `npm test`, `npm run build`, and `npm run desktop`. [The 0.4 guide](README-0.4.0.md) describes the existing standards workflow; [the 0.3 guide](README-0.3.0.md) describes the other workbench features.

## Workflow

1. **Analyze repository** creates a pinned snapshot and audits JS/TS, SQL scripts and supported embedded SQL strings. Re-analyze for newer source changes; **Rescan snapshot** reviews the saved copy.
2. Open **Coding standards → SQL, design & reusability**. The catalog lists procedures, views, functions, tables, triggers and SQL/query units with file/line evidence. Filter by object/query type or search names, paths and referenced names. Results are paginated, with stacked cards on small screens. Literal SQL values are withheld.
3. Choose **Design & reuse** for configured boundary violations, cycles, UI/data-access mixing, query-in-loop candidates, large functions, excessive imports, repeated implementations and repeated SQL shapes. Pattern-like module names are candidates, never certification that a design pattern is correct. Reuse suggestions require matching business meaning, permissions, transaction behavior and tests.
4. **Export report** includes the full object/query catalog, findings, reuse references, configuration provenance and coverage limitations.
5. Use **Agent desk** to request a reviewed SQL/code patch in explicitly selected files. The inherited SQL/design policy is supplied to the agent. Source sharing still needs approval. Proposals are not automatically applied or deployed.
6. In **Migration execution**, compare baseline and target findings before approving the isolated branch. All target errors and new warnings block by default. SQL object removal or declaration-contract changes are blocked by `sql-contract-change`; prepare a separately reviewed compatibility baseline for intentional breaking changes. The applied files and sign-off are rechecked.
7. Run **sql-lint**, **sql-test** and **architecture** verification using repository scripts `lint:sql`, `test:sql` and `test:architecture`. Existing lint/format/typecheck categories remain. Actual scripts run only in the prepared offline Docker environment. Missing tools/scripts are **Untested**, not passes. The current Node image does not automatically provide SQLFluff, another language runtime or a database. No test database is provisioned or connected by this release.

## SQL analysis boundaries

- Scripts: `.sql`, `.ddl`, `.psql`, `.tsql`. Tokenization handles comments, quoted identifiers, literals and PostgreSQL dollar-quoted bodies. Inventory is lexical declaration evidence. Supported simple units may additionally parse through the bundled SQL parser; unsupported syntax remains explicitly lexical-only.
- Embedded SQL: JS/TS literals, template strings, tagged SQL and recognized query-call arguments. Unique local `const` literal bindings can be associated with calls. Ambiguous, mutable, imported and runtime-computed inputs require actual program analysis. A query unit represents a literal/script unit, not every invocation or every statement inside a routine.
- Even a repository containing only unresolved database-call inputs requires explicit SQL lint/test verification; absent literal query text is not treated as absence of SQL risk.
- Python, C#, Java, Go, Ruby and PHP string extraction is lexical-only. Host-language dataflow, concatenation, comments/interpolation edge cases and loop ownership are not fully analyzed. Query builders, generated SQL, ORM runtime behavior and arbitrary dialect extensions are not comprehensively covered.
- Checks include wildcard projections, unbounded writes (outer `WHERE`), dynamic query construction/execution, credential literals, optional schema qualification/SQL Server NOCOUNT, join-count complexity, duplicate normalized query shapes and query calls in loops.
- Dialect defaults to `auto`; supported explicit choices are `postgres`, `mysql`, `sqlite`, `tsql`. Root SQLFluff dialect data can be read safely. Full SQLFluff configuration, templaters, rules and ignore scope require the actual tool. No repository SQL/plugin code runs on the host.
- Declaration-contract fingerprints detect name/removal and supported header/projection changes. They do not prove complete return-schema, overload, permission, exception or transaction compatibility. Database tests are still required.
- Limits retain the existing 2,000-file / 20 MB source audit budget and 512 KB per file. Additional limits: 1,000 SQL units and 15,000 tokens per unit. Omitted or unclosed input makes coverage incomplete. Lexical-only syntax support remains a visible external verification requirement even when the lexical inventory is complete.

## Policy and architecture

Adapt [examples/standards.json](examples/standards.json), copy it to `.traverse/standards.json` in the repository being reviewed, commit it and analyze a new baseline. The example boundary prevents `src/domain/**` from importing `src/ui/**`; replace it with your architecture. Architecture rules resolve common relative JS/TS paths; aliases, dynamic imports, type-only specifiers, bundler resolution and framework semantics need the actual build/architecture tests. No automatic pattern rewrite is claimed.

The `sql` section controls dialect, object schema qualification, SQL Server `requireNoCount`, join threshold and duplicate-query threshold. `requireNoCount` is checked only with explicit `tsql`. The `design` section controls function/import/duplicate thresholds and forbidden dependency pairs. Team policy may adjust candidate severities. Mandatory syntax/credential rules retain their existing behavior. Policy/tool configuration changes cannot be hidden inside a migration proposal.

Previous snapshots need **Rescan snapshot** for the new inventory. Older migration proposals should be regenerated against the expanded policy. Existing source remains untouched. This version does not add automatic database deployment or production rollback.

## Validation and further features

Run `npm test`, `npm run build`, then `$env:TRAVERSE_USE_BUNDLE='1'; npm run test:integration` in PowerShell. Integration uses a temporary repository and real bundled main/preload/renderer to verify inventory, catalog filtering, reuse tab, report export, themes and responsive layouts. App fixtures do not establish successful migration of a production database.

See [the researched feature roadmap](feature-roadmap.md) for proposed next capabilities. Recommended next work: a disposable database migration lab, followed by a change-impact explorer. These are recommendations, not already implemented functionality.

Official references: [SQLFluff configuration](https://docs.sqlfluff.com/en/stable/configuration/), [SQL Server parameterized execution](https://learn.microsoft.com/en-us/sql/relational-databases/system-stored-procedures/sp-executesql-transact-sql?view=sql-server-ver17), [PostgreSQL CREATE FUNCTION](https://www.postgresql.org/docs/current/sql-createfunction.html), [PostgreSQL CREATE VIEW](https://www.postgresql.org/docs/current/sql-createview.html).
