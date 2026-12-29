# Dependency security review — 0.7.0

Full installed-tree npm audit: **0 critical, 0 high, 7 moderate, 4 low** (11 total). Before remediation: 12 high, 8 moderate, 2 low. Counts describe npm advisories, not exploitability or penetration-test results.

Electron upgraded to 45.8.2. Scoped Nanoid and Mermaid parser overrides remove affected transitive versions; lodash-es and tar were also updated. Offline editor load/export is covered by native integration. Overrides need rechecking on dependency upgrades.

| Package | Severity |
|---|---|
| @electron/universal | moderate |
| @excalidraw/excalidraw | low |
| @excalidraw/mermaid-to-excalidraw | low |
| app-builder-lib | moderate |
| dmg-builder | moderate |
| electron-builder | moderate |
| electron-builder-squirrel-windows | moderate |
| katex | low |
| mermaid | low |
| minimatch | moderate |
| semver | moderate |

Remaining advisories include diagram-rendering dependencies and the packaging toolchain. Do not feed untrusted diagram code to unrestricted renderers. The app uses local generated diagrams, isolated Electron rendering and a restrictive production CSP; these controls do not establish advisory non-reachability. Do not force suggested major downgrades without compatibility review.

Recheck with `npm audit --json --ignore-scripts` before distributing another build. The portable executable is unsigned.