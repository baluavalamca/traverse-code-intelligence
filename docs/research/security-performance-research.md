# Security and performance research — 0.7.0

## Decisions

Use static candidate rules, explicit assurance gaps, passive browser observations and measured migration comparisons. Architecture decisions include security constraints and performance workload targets. Do not equate a static pass with application security, or a synthetic timing with production latency. Pin evidence to source fingerprints and block known current measured regressions.

## Official sources consulted

- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security): isolation, sandbox, permission restrictions and restrictive CSP.
- [Electron 45.8.2 release](https://releases.electronjs.org/release/v45.8.2): runtime upgrade.
- [OWASP DOM XSS prevention](https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html): unsafe DOM sinks require context review; heuristics do not prove exploitability.
- [OWASP SQL injection prevention](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html): parameterization and least privilege remain migration review requirements.
- [Microsoft performance testing](https://learn.microsoft.com/azure/well-architected/performance-efficiency/performance-test): workload-based baseline, target and operational validation.
- [Web Vitals](https://web.dev/articles/vitals): distinguish lab snapshots from field assessment.
- [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit/): disclose advisories and review updates rather than force incompatible downgrades.

## Required environment evidence

Owner authorization/tenant-boundary review; secrets and logging review; dependency audit; realistic workload/load test; database contracts and data reconciliation; rollback rehearsal. Browser URL-to-worktree association remains an owner attestation. Tool failures and missing evidence remain visible.
