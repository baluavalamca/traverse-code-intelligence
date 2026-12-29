# Traverse 0.3.0

Local Electron workbench for JS/TypeScript evidence analysis, offline diagrams, provider-assisted review and bounded migration proposals. This is a single-user application, not a deployed multi-tenant service. The older README describes the historical MVP; use this guide and `final-review-0.3.0.md` for current behavior.

## Launch

Open `release/Traverse 0.3.0.exe` (unsigned Windows portable build), or use `npm install` followed by `npm run desktop`. Node.js 22.12+ and Git are required for development. Docker and a preinstalled `node:22-alpine` image are needed for repository verification; no host execution fallback is used.

## Workflow

1. **Analyze repository** creates a snapshot. Git repositories use HEAD; non-Git folders use copied-file snapshots with a content identity. Original files stay unchanged. Sensitive configuration and links are excluded, with coverage limits disclosed.
2. **Connections** provides GitHub and Azure DevOps HTTPS read connectors. Branches resolve to commits before download. Configure a read-only token for private repositories. Credentials stay in memory unless the user chooses OS-encrypted persistence. The existing OpenAI environment credential is reused without displaying or copying it to the renderer.
3. **Feature analysis** runs 1–3 workers. TypeScript syntax trees extract JS/TS classes, interfaces, members, imports, React route/components, Express route calls and literal client requests. SQL uses a syntax parser; Prisma uses comment-aware tokens. Dynamic behavior remains unresolved. Read limits are explicit. Prior batches persist; failed/interrupted/cancelled work can be retried.
4. **Diagrams** provides architecture/import graphs, UML members/inheritance, data models and static client/API URL matches. No silent diagram-count limits remain. **Edit offline** opens the embedded Excalidraw canvas with bundled fonts. Export the edited scene or SVG; draw.io XML and Markdown are also supported.
5. **Official sources** collects approved vendor API/docs/blog metadata, headings and official release notes. Checks are cancellable and dated. Catalog: React, TypeScript, Vite, Express, Electron and Zod. This evidence is not a complete semantic API compatibility verdict.
6. **Reports** has distinct feature-scoped BRD drafts, use-case checklists, architecture/dependency documents, stakeholder summaries and traceability matrices. Business intent, roles and acceptance criteria stay unconfirmed until reviewed by an owner.
7. **Migration planner** stores package/target decisions against repository snapshot identity, checks known peer constraints and attaches official sources. Stay/upgrade/replatform trade-offs are review prompts. Cost/effort ranges use explicit owner assumptions; no gains are promised.
8. **Agent desk** supports OpenAI, Anthropic and Azure OpenAI. Analyst/planner/reviewer roles have no execution tools. Metadata sharing is opt-in, and source sharing requires explicit file selection. Input budget: 32 KB; output budget: 3,500 tokens; request timeout: 60 seconds. OpenAI retries once. JSON, evidence references and proposed file selections are validated. Actual usage is recorded; account-specific currency billing is not inferred.
9. **Migration execution** proposes exact dependency edits or selected agent edits. Review before/after content and approve the exact snapshot. Application creates a separate Git baseline and local branch. Stale proposals and secret-bearing source edits are rejected. No remote push occurs automatically.
10. Verification compares baseline and target commands in Docker with no network, a read-only source mount, a temporary working copy, 512 MB RAM and one CPU. Categories: unit, build, contract, E2E, visual, accessibility, security, performance and data scripts. Missing tools/scripts are not passes. Dependencies need a vetted prepared environment. Sign-off requires owner attribution, rollback-rehearsal attestation and exceptions for unverified categories. Production deployment and database rollback are not automated.
11. **Workflow runs** retains jobs, actions, errors and usage across restarts. History/documents can be pruned by retention policy; snapshot directories are not automatically deleted. User-provided narration can be imported and played. Generated voice orchestration is not implemented.

## Data boundaries

- Single OS-user workspace; no tenant/RBAC/PostgreSQL/object-storage service.
- Metadata and opted-in credentials use Electron safeStorage. Local source and migration copies are not independently encrypted by this application.
- Known token/password patterns are redacted from logs and exports; this is heuristic, not a guarantee for arbitrary sensitive strings.
- Static analysis never executes repository code. Verification is confined to the Docker worker, with no host fallback.
- Renderer sandbox/context isolation, explicit sender-checked IPC, local editor assets and blocked external navigation remain enabled.
- Build dependencies are not automatically installed from untrusted manifests. Automatic dependent-repository access, atomic cross-repository migration, general multi-language replatforming and production rollout are not implemented.

## Validation

Run `npm run build`, `npm test`, `npm run test:integration` and `npm run test:smoke`. The final review distinguishes live checks, fixture/mock checks and remaining requirements. Passing these app tests does not establish successful migration of an arbitrary production repository.

The build bundles desktop main/worker dependencies into `desktop/`; the Windows package runs those bundles. `npx electron electron/provider-smoke.cjs` is an optional live OpenAI check using generated fixture metadata and the approved environment key; it incurs a small provider call and is not part of the offline test suite.

## References

- [TypeScript compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API)
- [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)
- [GitHub repository API](https://docs.github.com/en/rest/repos/contents)
- [Azure DevOps Git API](https://learn.microsoft.com/en-us/rest/api/azure/devops/git/items/get?view=azure-devops-rest-7.1)
- [Excalidraw local assets](https://plus.excalidraw.com/docs/sdk/excalidraw/installation)
- [draw.io format](https://www.drawio.com/docs/reference/file-format/)
- [Docker isolation controls](https://docs.docker.com/reference/cli/docker/container/run/)

Excalidraw retains its upstream MIT license; bundled fonts retain their licenses. This application is not affiliated with Anthropic, Excalidraw or diagrams.net.
