# Traverse 0.8.0 — hardened pilot

Run `release/v0.8.0/Traverse 0.8.0.exe`. This portable build is unsigned and remains intended for controlled pilot use. It is not a production approval.

## What changed

- Latest full npm audit reports zero known advisories. Updated transitive dependencies retain the offline diagram editor, with native load/export regression coverage.
- Asynchronous OS encryption replaces deprecated Electron storage APIs. Durable metadata writes retain a previous checkpoint; damaged current metadata can recover while preserving the original damaged file. Unknown future schemas are never silently rewritten.
- Single-instance operation, shutdown flushing, interrupted-operation recovery and per-migration exclusion reduce conflicting writes and unknown partial applies. Partial applies require inspection and a new proposal.
- Baseline and target verification both retain source fingerprints. Removing/replacing persisted credentials cannot revive an old saved token after restart.
- Settings shows workspace health, checkpoint status and recovery notes; a support summary excludes source, credentials and absolute paths.
- Offline full-workspace backup/restore, publisher verification, production evidence gates, CI workflow, CycloneDX SBOM and third-party notices are included.

## Use

Continue using repository analysis, static standards, diagrams, architecture, research, retrieval, Browser lab and isolated migration proposals as described in README-0.7.0.md. Open **Settings → Workspace health & recovery** for storage status.

Close the app before making a full backup. Read [the operations runbook](docs/production/operations-runbook.md) before using `scripts/Workspace-Backup.ps1`. Restoration activates at the same original workspace path and requires the same Windows account. Checkpoints protect metadata only; source snapshots and artifacts require the complete backup.

For development: `npm ci`, `npm test`, `npm run test:reliability`, `npm run build`, `npm run test:integration`. For the same portable pilot packaging: `npx electron-builder --win portable --config.directories.output=release/v0.8.0 --publish never` after a successful build.

## Production release requirements

`npm run package:production` checks source-bound, fresh review reports and requires publisher signing. The current `release-approvals.json` deliberately leaves external checks Untested. Supply real independent security review, representative migration/database reconciliation, load and rollback/restore evidence, and contracts for the providers needed by your deployment. Configure signing credentials only through protected CI/environment secrets. The CI workflow is supplied; no hosted run or publication was performed here.

Read [the final review](final-review-0.8.0.md) and [production readiness report](docs/production/production-readiness.md). No customer database or paid provider credentials were used. Zero npm advisories is not a security certification.
