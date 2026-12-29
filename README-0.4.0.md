# Traverse 0.4.0 — repository coding standards

Open `release/v0.4.0/Traverse 0.4.0.exe`, the unsigned Windows portable app. For development, use `npm install` and `npm run desktop`. The existing architecture and workflows are described in [the 0.3 guide](README-0.3.0.md); this release adds standards auditing and migration enforcement.

## Use the checks

1. Choose **Analyze repository** or connect a repository. A standards audit is attached to the pinned snapshot automatically. Local Git snapshots use committed HEAD, so commit your intended configuration before analysis.
2. Open **Coding standards**. Review errors, warnings, hardcoded candidates, configuration provenance and coverage. Filter by severity, rule, file or symbol. **Rescan snapshot** scans the saved snapshot; re-analyze the source folder to capture newer local changes. **Export report** saves the findings with file/line references and remediation guidance.
3. Review the standards comparison in **Migration execution**. Proposed source edits inherit the snapshot policy and safe Prettier data configuration. The default gate blocks all target errors, newly introduced warnings and incomplete JS/TS coverage. Existing warning debt remains visible. The written isolated branch is rechecked; sign-off rescans it again.
4. Run the repository's **lint**, **format** and **typecheck** verification categories in the prepared Docker environment. Missing scripts, Docker, dependencies or tools remain **Untested**. The supported script names are `lint`, `format:check` and `typecheck`. Sign-off requires explicit owner exceptions for unverified external categories; static errors cannot be waived through those exceptions.

## What is checked

- AST-based JS/TS syntax, `var`, `debugger`, direct `eval`, console usage, explicit `any` and loose equality.
- Likely credential literals, service URLs/IPs, fixed URL template origins, machine paths, unexplained numeric literals and repeated strings. Literal values are withheld from findings and report text. These are heuristic review candidates: legitimate public URLs or domain constants may need a policy allowance. This is not a comprehensive secret scanner.
- Supported root ESLint rule severities from data configuration; root EditorConfig whitespace/newline rules; trusted Prettier formatting with safe JSON/YAML/package options; explicit TypeScript strictness settings. Nested configuration scope is disclosed for external verification rather than applied globally.
- Executable ESLint/Prettier config and repository plugins are discovered but never executed on the host. Full lint semantics, inherited TypeScript configuration and custom formatter plugins require the actual repository tools in Docker. Supported data options do not replace those tools.

## Team policy

Copy [examples/standards.json](examples/standards.json) to `.traverse/standards.json` **in the repository being analyzed**, adapt the entries, commit it and analyze a new snapshot. It is configuration data, never executable code. Example URL allowances are placeholders for your team; replace them. Exclusions are counted in coverage. `syntax-error` and `hardcoded-secret` remain errors even if a style override attempts to disable them. Teams can set `failOnExistingWarnings: true` for a warning-free target. Policy/config changes in a migration are blocked and require a separately reviewed baseline.

The audit has explicit limits: 12,000 inventory entries, 2,000 JS/TS files, 512 KB per file and 20 MB of source. Symlinks, omitted files and read failures produce coverage gaps. Other languages require their own tools. Snapshot exclusions remain exclusions: files such as secrets omitted by snapshotting cannot be audited. Static coverage means coverage of the supported checks, not proof of complete correctness.

## Validation and remaining scope

Run `npm test`, `npm run build`, then `$env:TRAVERSE_USE_BUNDLE='1'; npm run test:integration` in PowerShell. Integration uses a temporary local repository through the real bundled main/preload/renderer, checks persistence and exports, and captures the standards screen at four widths. It does not call a model provider.

This release does not close the broader gaps listed in [the previous final review](final-review-0.3.0.md), including general multi-language migration, production deployment, cross-repository orchestration and generated narration. Docker is unavailable in the current validation environment, so no live repository lint/type/build result is claimed.

## Official references

- [ESLint configuration files](https://eslint.org/docs/latest/use/configure/configuration-files)
- [Prettier CLI](https://prettier.io/docs/cli) and [API](https://prettier.io/docs/api)
- [TypeScript configuration](https://www.typescriptlang.org/tsconfig/)
