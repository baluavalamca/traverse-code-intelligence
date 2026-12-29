# Final review — coding standards and hardcoded values

## Requirement and result

The requested addition is implemented for JavaScript/TypeScript: audit an existing repository, retain its supported coding standards, identify hardcoded-value candidates with evidence, and check proposed and applied migration code against the pinned baseline. It does not establish full compliance for arbitrary languages or executable lint configurations.

Assumptions: snapshot-based review; existing root standards take precedence over defaults; literal findings require context; original repositories remain unchanged. The default migration policy blocks errors and new warnings, while preserving visible baseline warning debt.

## Changes

- `electron/standards.cjs`: bounded AST audit, safe configuration discovery, file/line evidence, secret-value withholding, trusted formatting, fingerprints and baseline/target comparison.
- `electron/platform.cjs`, `electron/migrations.cjs`, `electron/agents.cjs`: automatic baseline audits, inherited agent context, proposal/application/sign-off gates, drift checks and external verification categories.
- `electron/main.cjs`, `electron/preload.cjs`: sender-checked scan/report IPC.
- `src/StandardsView.tsx`, `src/standards.css`, `src/main.tsx`, `src/PlatformViews.tsx`, `src/workbench-types.ts`: standards navigation, filters, export, provenance, coverage and migration comparison.
- `electron/standards.test.cjs`, `electron/integration.cjs`, `electron/smoke.cjs`: regression and desktop integration checks, with temporary test browser profiles isolated from user preferences.
- `package.json`, `package-lock.json`: 0.4.0 and trusted formatting/configuration/glob dependencies.
- `examples/standards.json`, `README-0.4.0.md`, `README.md`: policy example and usage.

Final review fixed nested lint configuration being applied outside its scope, metadata keys being mistaken for credentials, and long snapshot identity wrapping on narrow screens. Nested configuration now remains explicit external verification work. Configuration changes cannot silently weaken a migration's baseline policy.

## Validation

| Check | Result and evidence |
|---|---|
| Automated tests | 31 passed, zero failures. Includes AST checks, values withheld, executable config never loaded, inherited severities, scoped configs, formatting, regression blocking, isolated application and sign-off rechecks. |
| Build | TypeScript and Vite build passed; desktop main/worker dependencies bundled. Upstream Excalidraw/Radix directive and chunk-size notices remain. |
| Bundled Electron integration | Real temporary source snapshot, two feature workers, durable state, reports/plans, audit attachment/rescan and Markdown report bridge passed. |
| Rendered interaction | Coding standards navigation shows the real fixture audit with two endpoint warnings; text filter changes visible findings. No sample success data is substituted. |
| Responsive checks | 375, 768, 1024 and 1440 window widths: no document horizontal overflow. Desktop and mobile screenshots inspected. |
| Themes | Claude-inspired light and dark rendered with the fixture audit. |
| Page identity / blank page / overlay | Correct Traverse title, meaningful screen, no framework error overlay. |
| Console | Browser preview had one missing favicon request (404), no observed runtime exceptions. Electron smoke passed with Node unavailable in renderer. |
| Packaged resources | The release ASAR loaded successfully and exposed `scanStandards` and `standardsReport`; renderer Node access remained unavailable. |
| Full repository tools | Untested: Docker is unavailable. No actual production repository lint, type check, build or migration equivalence is claimed. |

The browser skill/plugin was absent; available Playwright tooling was used for browser preview. Native Electron integration validated the real desktop bridge and hydrated repository state. Preview URL: `http://127.0.0.1:5175/`. UI evidence: `standards-1440-preview.png`, `standards-375-preview.png`, `standards-dark-preview.png`.

## Limits and next step

Hardcoded values are heuristic candidates, not a verdict that every constant is wrong. Checks cover supported JS/TS rules, safe root configuration and bounded files. Repository-specific plugins, scoped rules, external presets and other languages require their actual tools. Excluded snapshot files are not scanned. Policy exclusions and bounds remain visible; complete static coverage is not complete semantic verification.

This is an unsigned portable Windows build with Electron's default icon. Package signing and a custom application icon remain release polish work. Formatter/linter ignore files and advanced configuration semantics must be verified with the actual repository commands; Traverse policy exclusions are separate.

Use **Analyze repository → Coding standards → review/export → Migration execution**. Adapt `examples/standards.json` in the repository being analyzed when needed. Next, prepare Docker with vetted dependencies and run its actual lint/format/type checks before owner sign-off. Broader unfinished requirements from `final-review-0.3.0.md` remain open; this release does not claim that the entire original platform specification is complete.
