# Traverse 0.7.0

Security and performance now accompany coding/SQL standards and migration architecture. Existing offline diagrams, research/MCP, retrieval, parallel feature analysis, themes and migration worktrees remain available.

## Use

1. Run `release/v0.7.0/Traverse 0.7.0.exe`, or `npm run desktop` from this folder.
2. Analyze a local repository. Open **Security & performance**, rescan and review candidates by file/rule. Static analysis covers supported JavaScript/TypeScript; it does not execute the repository or certify security.
3. In **Architecture studio**, enter security requirements and workload/performance targets. Review trade-offs and unresolved assumptions before approving a recommendation.
4. In **Browser lab**, run the same browser, steps and viewports against baseline and target URLs. For migration evidence, select the migration and side, then attest that the URL serves the corresponding source snapshot. Repositories must have been applied to an isolated target worktree before target binding.
5. In **Security & performance**, select both runs and compare. Current failing measured evidence blocks sign-off. Set `performance.requireMeasuredComparison: true` in the repository standards policy to require passing measured evidence. See `examples/standards.json` for configurable budgets.
6. Resolve new static security errors before applying/signing off. Re-run external verification after source changes. Unverified categories still need explicit owner exceptions; a measured performance failure cannot be waived this way.

## What is measured

Browser evidence includes navigation timing, transferred bytes, request counts and scripted-step duration; LCP/CLS are lab snapshots. Passive observations cover transport, selected response headers and cookie flag counts, without saving cookie values. Script duration includes automation waits. These are single synthetic runs, not field Core Web Vitals, load tests or percentile latency measurements.

## Limits and operational review

Authentication, authorization, tenant boundaries, secret lifecycle, backup/restore, production load and database behavior require environment-specific validation. SQL inventory/rules are not a substitute for executing database contract tests. Docker verification remains unavailable on this machine. Browser origin-to-source association is owner-attested. No paid model call was used for this release validation.

See [final review](final-review-0.7.0.md) and [dependency advisory review](dependency-security-review-0.7.0.md). The build is unsigned; remaining advisories are disclosed. Other MCP providers require their own configuration and credentials; Microsoft was previously live-validated.
