# Verification reconciliation — 2026-12-28

## Standard command

`npm test` invokes `scripts/verify-tests.sh`. The runner executes each non-empty `tests/*.test.ts` file directly, aggregates the Node test summaries, and supports `npm test -- --json` for machine-readable counts.

## Current result

The authorized run produced:

| Measure | Result |
|---|---:|
| Test files discovered | 169 |
| Executable test suites | 164 |
| Zero-byte placeholders | 5 |
| Declared test cases | 581 |
| Passed cases | 579 |
| Failed cases | 0 |
| Skipped cases | 2 |
| Cases not executed | 0 |

The two skipped cases are `tests/postgres-client.test.ts` and `tests/postgres-state.integration.test.ts`. Both require `HPCC_TEST_DATABASE_URL`; the variable was unset. No database connection was attempted.

## Placeholder disposition

The five zero-byte files are preserved placeholders, not executable suites. Their responsibilities are covered by substantive suites:

| Placeholder | Existing substantive coverage |
|---|---|
| `tests/context.test.ts` | `context-compiler`, `context-engine`, `application-runtime`, `context-benchmark` |
| `tests/execution.test.ts` | `execution-registries`, `workflow-executor`, `sop-workflow`, `owner-command-priority` |
| `tests/governance.test.ts` | `governance`, `governance-authorization`, `governance-registries`, `security` |
| `tests/integration.test.ts` | `adapters`, `runtime-resource-integration`, `application-runtime`, `web-command-center` |
| `tests/security.test.ts` | `security`, `governance-authorization`, `adapters`, `resources`, `owner-command-priority` |

They remain visible and are counted as placeholders; they are not populated with duplicate or meaningless tests.

## 581 versus 582

The preceding `580 passed, 2 skipped, 582 total` statement used an inconsistent denominator: it added skipped cases to a passing-case count while the current runner reports the discovered-case total including skips. The current workspace has 581 declared cases: 579 passed + 2 skipped. The additional case relative to the earlier 580-case snapshot is the substantive `tests/application-boundary.test.ts` added for the ASSE composition boundary. No prior case was removed or lost.

## Environment-dependent suites

The CLI and web suites initially failed only because restricted sandbox execution denied child-process creation and loopback sockets (`EPERM`). With authorized local execution permissions, `tests/application-cli.test.ts` passed 2/2 and `tests/web-command-center.test.ts` passed 3/3. These are environment constraints, not suppressed failures.

## Limitations

The PostgreSQL cases remain unverified until an owner-authorized isolated PostgreSQL test environment supplies `HPCC_TEST_DATABASE_URL`. This does not authorize a production connection or migration.
