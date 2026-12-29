# Traverse operations runbook

## Workspace backup and restore

The default Windows workspace is `%APPDATA%/Traverse/workspace-v3` (confirm the actual Electron userData directory for your installation). Metadata is encrypted for the Windows user. Source/artifact files are local plaintext files. Use a private backup destination on an access-controlled volume.

1. Close Traverse and verify no Traverse process is running.
2. Run `scripts/Workspace-Backup.ps1 -Mode Backup -Source $workspace -Destination $newBackupFolder` in PowerShell 7. Both paths must be explicit. The destination must be new and outside the source.
3. The script copies the complete workspace, retains directory ACLs and records a SHA-256 file inventory. This inventory detects accidental modification; it does not authenticate an attacker-controlled backup.
4. Rehearse with `-Mode Restore -Source $backupFolder -Destination $newRestoreFolder`. Existing destinations, symbolic links, unsafe paths, changed inventories and changed bytes are rejected.
5. To activate recovery, keep Traverse closed. Preserve the existing workspace folder, then place the restored folder at the **same original workspace path**. Metadata contains absolute snapshot/worktree paths; relocating it to a different active path is not supported. Start Traverse under the original Windows account and verify repository, run and artifact records.

The scripts do not remove or overwrite an existing workspace. OS-account changes, expired/corrupt key material and backups that omit snapshots require administrator/owner recovery. Do not delete originals until application-level checks pass.

## Corruption or interrupted operations

On startup, current metadata is decoded and validated before use. A damaged file can recover from the previous durable checkpoint; the damaged bytes are preserved. A future schema is never silently downgraded. If both copies fail, startup stops without replacing them. Restore an offline backup or use a compatible app and the original OS account.

Interrupted feature jobs become Interrupted. An interrupted migration apply may leave a partial isolated directory: inspect it, preserve useful diagnostics, and create a new proposal. Never rerun an unknown partially completed apply automatically. Original source repositories are unchanged by this workflow. External database side effects require the database owner's rollback procedure.

If persistence fails, stop making changes, preserve the workspace, check disk space/permissions and export only a non-sensitive support summary if the UI remains usable. Do not bypass OS encryption or disable schema checks.

## Build and release

Use `npm ci`, `npm run audit:security`, `npm test`, `npm run test:reliability`, `npm run build`, and `npm run test:integration` on Windows with installed Edge. Generate the SBOM using `npm run sbom`. Docker commands require a separately approved preinstalled image/runtime; missing Docker remains Untested.

The workflow under `.github/workflows/desktop-quality.yml` uses pinned actions and read-only repository permissions. Configure the protected production environment and signing secrets in the actual GitHub repository. The workspace here has no Git remote, so no hosted workflow or release was triggered.

For each external gate in `release-approvals.json`, attach an actual reviewed report, reviewer, date and report digest. Use `scripts/release-gate.cjs` exported `sourceHash`/`hash` helpers to bind evidence to source and lockfile. Do not change Untested to Pass without performing the check. Reviews expire after 30 days or any source/lock/report change. The script cannot authenticate the person who edits local approval JSON; protect it with repository reviews and branch controls.

`npm run package:production` refuses incomplete evidence and unsigned production packaging. After signing, run `scripts/Verify-Release.ps1` with the executable, exact version and certificate thumbprint from a trusted channel. Never use the certificate discovered from an untrusted download as the expected publisher. Signing alone does not establish application security.

## Manual updates and rollback

Close Traverse and take a complete workspace backup before upgrading. Verify the new executable's Authenticode signature, expected publisher and exact version before launching it. Keep the prior verified executable and backup. If the new build cannot open its state, preserve both copies and restore the complete prior workspace at the original path before running the old build. Never let an older application write an unsupported newer schema. Automatic update installation is not configured for this portable release.

## Acceptance environment

Use a representative repository and approved non-production database copy. Establish baseline test results, authorization cases, data counts/checksums, representative performance budgets and a reversible migration. Run baseline and target contracts, reconcile rows/schema/procedure behavior, verify backup restoration and document actual elapsed recovery. Record provider-specific auth/rate-limit/failure tests only for the providers required by the deployment. No customer-specific database or external provider was supplied during local hardening.
