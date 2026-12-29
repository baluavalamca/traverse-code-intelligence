# Traverse desktop workbench

**Current version: 0.8.0 (pilot).** See [the current usage guide](README-0.8.0.md), [the final review](final-review-0.8.0.md) and [the feature roadmap](feature-roadmap.md). The text below records the earlier MVP and is retained for history.

An Electron + React + TypeScript local MVP for repository inventory, offline diagrams, official-source checks, parallel feature analysis and migration planning. Claude-inspired warm light theme and charcoal dark theme. No affiliation with Anthropic.

## Run

Requires Node.js 22.12+ and npm. Dependencies are already installed in this workspace.

```powershell
npm install
npm run desktop
```

For UI-only browser preview: `npm run dev`. For a portable Windows executable: `npm run package` (output in `release/`). The executable is unsigned. The delivered portable build uses store compression to avoid a slow compression pass; it is approximately 373 MB.

## Use

1. Start in the clearly labeled sample workspace.
2. Click **Analyze repository**, then **Choose repository folder** in Electron. Choose an existing local GitHub or Azure DevOps clone.
3. Read source counts, declared npm dependencies, evidence references and coverage gaps in **Code insights**. Mark findings reviewed with their status buttons.
4. Enter a proposed target in **Migration planner** to create a draft review checklist. This does not verify compatibility or modify code.
5. In **Reports**, export the inventory and any draft roadmap as Markdown. Export before closing; inventory and review state are session-only.
6. In **Feature analysis**, select candidate feature folders and run 1–3 independent workers. Expand each job for evidence, errors and coverage gaps. Cancel stops queued and running work; completed outputs remain.
7. In **Diagrams**, select architecture, UML classes, database or API flow. Export editable `.drawio` or `.excalidraw`, SVG, or a Markdown diagram report. Open editable files in your locally installed editor. Diagrams work without internet. The external editors are not bundled.
8. In **Official sources**, run an explicit online metadata check. It fetches vendor docs, API references, blogs and official GitHub release APIs for six catalogued libraries, without sending repository code. Failures remain visible.
9. Switch themes using the header or **Settings**. Theme and provider preference persist locally.

## Implemented scope

- Responsive navigation, tables, reports, theme controls and draft roadmap form.
- Native directory picker, read-only file inventory, package.json dependency extraction with approximate file/line references, Git branch and commit reference.
- Bounded scan: 12,000 files, depth 16, manifest size 1 MB; skips symlinks and dependency/build directories.
- Explicit unsupported or untested findings and working-tree versus commit caveat.
- Feature folder discovery and 1–3 worker threads with 30-second / 64 MB worker limits, 120 files and 2 MB input per feature; cancellation and per-feature state/results.
- Static class/extends and Express endpoint extraction; basic SQL CREATE TABLE / REFERENCES and Prisma model extraction. This is regex-based and owner review is required.
- Architecture containment/import drafts, UML class/inheritance drafts, database schema drafts and API declaration flow drafts, with editable draw.io XML, Excalidraw scene JSON, SVG, and Markdown exports.
- Explicit official endpoint checks with date, URL, status, page title and release tags. Catalog: React, TypeScript, Vite, Express, Electron, Zod. Three concurrent requests, 18 endpoints maximum, 10 seconds per request, first 128 KB, vendor-host redirects only. Endpoint metadata is not a semantic compatibility audit or full blog analysis.
- Report export includes feature statuses and source checks with native save dialog; browser preview supports downloaded reports.
- Sandboxed renderer, context isolation, no Node integration, narrow IPC, sender validation and blocked navigation.

## Limits and next implementation phase

This is a working local MVP, not the complete distributed agent platform in the supplied requirements. It does not authenticate GitHub/Azure DevOps, resolve dependent repositories, build a complete symbol graph or runtime screen flows, resolve every package’s current version or compatibility, conduct security audits, run tests, call models, synthesize voice, generate confirmed feature BRDs, estimate costs, modify source, or run durable migration jobs. Provider selectors record a preference only. Static feature workers and diagram generation are available; multi-feature agent migrations and durable execution are not. Official source checks retrieve metadata and supported vendor release tags, not an exhaustive analysis of documentation or blog contents. Reports share an inventory-based foundation and include owner-review requirements; business intent is unconfirmed. A roadmap is a generic planning checklist.

The next phase should implement one authenticated connector, immutable commit snapshots, a durable job service, parser/evidence workers, encrypted credential storage, provider adapters with explicit code-sharing policy, semantic release-note and API compatibility research beyond metadata checks, isolated build/test workers, and reviewed branches. Confirm supported languages and acceptance repositories first. Preserve read-only defaults until those gates are implemented.

## Validation

`npm run build` runs TypeScript checking and Vite production build. `npm test` runs six tests covering inventory, static feature extraction, concurrency, cancellation, official-source failure/redirect handling and diagram exports. `npx electron electron/integration.cjs` verifies real main/preload/renderer IPC: a stubbed test folder picker inventories two feature folders and runs their workers to completion. This does not automate the native folder picker itself. `npx electron electron/smoke.cjs` checks production renderer loading, preload bridge and Node isolation and captures `desktop-preview.png`; the smoke test uses software rendering. Browser checks covered 375, 768, 1024 and 1440 px, light/dark themes and draft roadmap creation. Native folder/save dialogs require interactive use; their complete paths were not automated.

Implementation follows [Electron context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation), [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) and [Vite setup guidance](https://vite.dev/guide/).

The generated visual reference is `design-concept.png`. The implementation intentionally uses shorter headings, accurate sample counts, truthful coverage labels, and a lighter sidebar. Reviewed layout, typography, palette, table structure, workflow steps, and responsive collapse against the reference. It preserves the design direction, rather than claiming pixel identity. The overview was inspected in the in-app browser at 1440 × 1000 and the actual production Electron screenshot was compared using image inspection. Copy changes from the concept are intentional: the heading is “Clarity before change.”, dependency count reflects the nine supplied sample entries, and sample findings avoid unsupported version claims. No page-level overflow was observed at the four checked sizes; tables scroll internally.

## Diagram format references

- [draw.io XML format](https://www.drawio.com/docs/reference/file-format/)
- [draw.io offline Desktop](https://www.drawio.com/docs/security/diagrams-offline/)
- [Excalidraw scene JSON](https://plus.excalidraw.com/docs/sdk/codebase/json-schema)

Exports are schema-shaped and unit checked, but opening them in installed external editors has not been verified in this session. Features are grouped by candidate folders, not inferred confirmed business requirements. Review all outputs before use. New UI views were inspected at desktop and 375 px; diagram previews scroll within their canvas. See `diagrams-preview.png` for the production render.
