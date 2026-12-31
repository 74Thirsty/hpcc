# HPCC operational acceptance evidence

Date: 2026-12-28 UTC
Repository: `/root/home/Apps/hpcc`
Source revision: `bf1ff63106dd9a098cd7537acb4f23c09af14aba` plus the uncommitted working-tree changes listed below
Environment: Linux container, Node.js 26.15.1, Python 3.14, UV, local filesystem; no production credentials, broker, market-data feed, news provider, model provider, or database URL
Execution policy: no GitHub Actions, deployment, service interruption, or live financial transaction

## Result matrix

| ID | Result | Evidence / limitation |
|---|---|---|
| OP-001 | NOT RERUN | Existing UV/npm installation is present. A fresh clone/install was not performed after this working-tree change. |
| OP-002 | PASS — LOCAL | Bounded real default command `uv run hpcc` initialized the supervisor and printed health/restriction diagnostics. |
| OP-003 | PASS — BOUNDED LOCAL | The default process remained active for the probe interval and executed monitoring ticks. This is not production continuous-operation evidence. |
| OP-004 | PASS — LOCAL | Canonical runtime, Stratagem domain, ASSE services, durable checkpoint store, workflow repository, and Command Center composition initialized. |
| OP-005 | NOT VERIFIED | No live agent/provider transport or owner-authorized assignment workload is configured. Existing orchestration tests remain local contract evidence. |
| OP-006 | BLOCKED | No market-data or financial-news acquisition dependency is configured. The application reports this and does not fabricate events. |
| OP-007 | NOT VERIFIED | 101 strategy detectors/contracts are locally integrated, but no live surveillance feed or operational qualification chain exists. |
| OP-008 | NOT VERIFIED | Context compilation is locally tested; no external operational workflow exercised it through a live assignment. |
| OP-009 | BLOCKED | No model provider credentials/transport are configured; selective inference remains fail-closed. |
| OP-010 | NOT VERIFIED | SOP/workflow contracts pass locally; no owner-authorized live workflow workload was executed. |
| OP-011 | PASS — LOCAL | Authenticated owner command/intervention and priority tests pass through the running Command Center/runtime boundary. |
| OP-012 | BLOCKED | No authorized broker or test execution environment is available; no order was submitted. |
| OP-013 | BLOCKED | No account/portfolio provider is configured. |
| OP-014 | PASS — LOCAL | File-backed operational checkpoints and workflow records persist with optimistic versions; lifecycle test passed. |
| OP-015 | PASS — LOCAL | Restart-version continuity and workflow repository recovery tests passed. |
| OP-016 | PASS — LOCAL | Command Center fetched an authenticated state snapshot from the running canonical runtime; lifecycle test passed. |
| OP-017 | PASS — LOCAL | Missing configuration, market data, brokerage, resource registries, and Command Center credentials were explicitly reported. |
| OP-018 | PASS — LOCAL | SIGTERM produced controlled shutdown logging and a persisted checkpoint in the real default-command probe. |
| OP-019 | PASS — LOCAL | `npm test`: 165 executable suites, 582 passed, 0 failed, 2 skipped PostgreSQL cases, 0 not executed; Python: 3/3. |
| OP-020 | PARTIAL | Existing traceability and acceptance registers were preserved and extended; external/independent requirements remain open rather than being relabeled. |

## Changed source register

- `core/application/cli.ts` — default invocation now starts the operational application; `--check` remains validation-only; signal handling and bounded verification mode added.
- `core/application/operational.ts` — lifecycle supervisor, fail-closed dependency diagnostics, durable file state store, durable workflow repository composition, recovery, monitoring, Command Center wiring, and controlled shutdown.
- `tests/operational-application.test.ts` — startup/checkpoint/shutdown, restart durability, and running-runtime Command Center evidence.
- `README.md` — canonical startup, state, Command Center, and restriction instructions.
- `docs/IMPLEMENTATION-TRACEABILITY.md` — source-level implementation and evidence entry.

This record is evidence for the local implementation increment. It is not an owner acceptance declaration and does not claim completion of blocked external requirements.
