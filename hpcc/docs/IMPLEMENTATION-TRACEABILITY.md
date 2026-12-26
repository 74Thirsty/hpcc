# HPCC Implementation Traceability Register

Snapshot: 2026-12-26T18:50:38Z
Authority: ST-ENG-HPCC-003 Rev 001, ST-ENG-HPCC-003-A001, and ST-ENG-HPCC-003-A002
Repository baseline: `06c92be121edef96ee8f18eac892e107bafdf003`; current implementation HEAD at snapshot must be read from Git.

This register records observed evidence, not completion. A row status applies to the whole requirement; partial source code or tests do not imply acceptance. `BLOCKED` is reserved for a verified condition preventing all remaining productive work on that requirement.

## Current strategy progress

| Measure | Count | Evidence / meaning |
|---|---:|---|
| Strategies identified | 101 | `docs/HPCC-STRATEGY-PARITY.csv` owner-established inventory |
| Detector implementations | 4 | STRATEGY-001, 002, 004, and 005; STRATEGY-003 is policy-only, not counted as a directional detector |
| Detectors integrated | 4 | Canonical runtime exact-ID dispatch for 001, 002, 004, and 005 |
| Detectors tested | 4 | Dedicated detector tests plus runtime integration tests |
| Detectors passing verification | 4 | All 4 integrated detectors pass positive and negative or insufficient-data coverage; additional applicability branches remain limited |
| Detector strategies incomplete | 97 | 101 inventory entries minus 4 executable integrated detectors; one of the 97 is DCA (policy-only, not a directional detector) |
| Policy-only entries | 1 | STRATEGY-003 DCA; no directional detector claim |
| Requirement reconciliation | 12/12 rows present | Statuses and residual gaps remain requirement-level; no overall acceptance is claimed |

| Requirement ID | Implementation source paths | Integration path | Verification evidence | Result / limitations | Status |
|---|---|---|---|---|---|
| HPCC-REQ-001 | `core/application/{config,runtime,cli}.ts`; `core/organization/registry.ts` | `uv run hpcc --check` -> config parser -> runtime factory; runtime compiles context and exposes a limited strategy dispatch | Fresh-clone command printed READY; application and Python suites passed at the last verification snapshot | No assignment scheduler, agent/model runtime, workflow engine, full trading cycle, recovery loop, or diagnostics surface. | INTEGRATED — NOT VERIFIED |
| HPCC-REQ-002 | `core/context/compiler.ts`; `core/application/runtime.ts` | `compileAssignment` validates registered position jurisdiction, then calls `compileContext`; persistence port can record its manifest | `tests/context-compiler.test.ts`, `tests/application-runtime.test.ts` | Core source provenance, mandatory source policy, budget behavior, and dispatch path tested. Conflict resolution, invalidation/refresh, actual model tokenizer, agent invocation, and measured production efficiency remain absent. | INTEGRATED — NOT VERIFIED |
| HPCC-REQ-003 | `core/resources/mcp.ts`; `core/resources/registry.ts` | Runtime-wide inventory and verified external MCP transport are not wired | `tests/mcp-registry.test.ts`, `tests/resources.test.ts` | In-memory inventory contract exists; exhaustive authorized MCP/tool schemas, live health checks, and per-position capabilities are not established. | IMPLEMENTED — NOT INTEGRATED |
| HPCC-REQ-004 | `core/resources/assets.ts`; `core/resources/registry.ts` | Asset registry is not wired into strategy applicability, risk, or order preparation | `tests/assets.test.ts`, `tests/resources.test.ts` | Registry foundation tests pass; required venue/session/order constraints and complete asset-class enforcement are missing. | IMPLEMENTED — NOT INTEGRATED |
| HPCC-REQ-005 | `core/resources/brokers.ts`; `core/resources/registry.ts` | Broker index is not wired into account selection, strategy applicability, validation, or routing | `tests/brokers.test.ts`, `tests/resources.test.ts` | Foundational facts and verification states are modeled; authoritative complete broker data and verified live connectivity are absent. | IMPLEMENTED — NOT INTEGRATED |
| HPCC-REQ-006 | `core/trading/strategies/{adaptive-moving-averages,breakout-continuation,dca,elliott-wave-proxy,fibonacci-retracement}.ts`; `core/trading/strategies/catalog.ts`; source denominator `docs/HPCC-STRATEGY-PARITY.csv` | `core/application/runtime.ts` dispatches exact IDs 001, 002, 004, and 005 after position/jurisdiction/capability checks; DCA 003 remains policy-only | Dedicated detector tests for 001, 002, 004, 005; `tests/dca.test.ts`; `tests/application-strategy-integration.test.ts`; `tests/strategy-catalog.test.ts` | 4 of 101 inventory entries have executable integrated detectors; 4/4 pass current detector and integration tests. STRATEGY-004 mirrors source's heuristic five-swing proxy and explicitly tags unvalidated. STRATEGY-005 implements the source's 60-close high/low 38.2%, 50%, 61.8% levels, 2% proximity rule, direction from close vs 20 bars prior, ATR(14) stop 1.1x and target 2x. Both preserve unverified asset applicability; no profitability claim. Remaining 97 entries are incomplete for the detector requirement, including one policy-only DCA entry. | INTEGRATED — NOT VERIFIED |
| HPCC-REQ-007 | `core/trading/lifecycle.ts`; `core/application/runtime.ts` | Existing lifecycle is not composed into a canonical autonomous account/market scheduler | `tests/trading-lifecycle.test.ts` | Only deterministic simulated lifecycle exists. No live account adapter, autonomous scan loop, multi-account execution, reconciliation, or recovery integration. | IMPLEMENTED — NOT INTEGRATED |
| HPCC-REQ-008 | No canonical complete SOP runtime inventory located in the implemented code paths | Not integrated | No complete SOP-coverage verification performed | Comprehensive action coverage and machine-resolved SOP data are absent. | NOT IMPLEMENTED |
| HPCC-REQ-009 | No canonical executable SOP workflow engine implemented | Not integrated | No workflow acceptance test executed for all operational actions | Includes owner purchase/sale priority workflows and bypass prevention; neither implemented. | NOT IMPLEMENTED |
| HPCC-REQ-010 | `pyproject.toml`; `uv.lock`; `hpcc_cli/__init__.py`; `core/application/cli.ts`; `README.md` | UV console command dispatches to the canonical TypeScript application CLI | `uv sync --locked`, `uv run hpcc --check ...`, fresh-clone install/startup, Python unit tests, TypeScript typecheck and suite passed | UV installation and configuration/startup validation work; the CLI is not a complete autonomous application. | INTEGRATED — NOT VERIFIED |
| HPCC-REQ-011 | Git remote and publication state | Existing authorized SSH identity -> direct force-push to `main` | Published commits and remote HEAD read-back verified; tracked `.github/workflows/` inventory was empty at publication checks | Publication path tested and synchronized; credential exclusion requires a dedicated secret scan and cannot be inferred from a successful push. | INTEGRATED — NOT VERIFIED |
| HPCC-REQ-012 | `pyproject.toml`; `uv.lock`; `package-lock.json`; `README.md`; runtime/CLI tests | Fresh clone -> `uv sync --locked`, `npm ci`, runtime check, local tests and typecheck | Fresh-clone run succeeded at commit `d1ca2e64959b64f5f2962ac57e4f8cc5995c2444` | Fresh-clone installation and current initialization command verified. Remaining complete workflow, all-strategy, persistence recovery, SOP, integration, and operating diagnostics acceptance is not satisfied. | INTEGRATED — NOT VERIFIED |
| ST-ENG-HPCC-003-A/B — Canonical integration | `core/application/runtime.ts`; `core/persistence/state-store.ts`; `pilot/` preserved | Runtime can call injected state-store port to persist compiled assignment provenance; pilot remains preserved | `tests/application-runtime.test.ts`; `tests/persistence.test.ts` | Assignment-manifest write tested against a test double, not a live PostgreSQL service. Pilot has not been consolidated or retired; source artifacts preserved. | INTEGRATED — NOT VERIFIED |
| ST-ENG-HPCC-003-C — Historical record | No `LIVE_STATE.md` existed at the verified repository snapshot | None | Repository inventory showed the file absent; no historical file was edited or created | No existing historical contents were available to preserve. | NOT IMPLEMENTED |
| ST-ENG-HPCC-003-D — Organizational architecture | `core/organization/registry.ts`; `core/application/runtime.ts` | Strategy/context invocation checks registered position and jurisdiction | `tests/organization.test.ts`; runtime tests | Position IDs and graph validation are active for limited runtime paths. Complete owner hierarchy, loaded organization data, identity binding, and all capability enforcement are not established. | INTEGRATED — NOT VERIFIED |
| ST-ENG-HPCC-003-E — External integrations | `adapters/*` remain unimplemented; registry interfaces exist | No live Hermes/Discord/MCP/broker/data/provider service wired to canonical runtime | No external connectivity was claimed; tests exercise only local contracts | Internal contracts are partial; live service config/access was not changed or verified. | IMPLEMENTED — NOT INTEGRATED |
| ST-ENG-HPCC-003-F — Operational interface | `web/` scaffold remains unimplemented | No runtime-backed user interface | No operational UI test | Health output is CLI-only; requested web visibility and owner command submission are absent. | NOT IMPLEMENTED |

## Verified test commands

At this implementation snapshot: `npm run typecheck` — passed; `npm test` — 82/82 passed; `npm run test:python` — 3/3 passed; `uv run hpcc --check --config .verification-config.json` — READY with strategy counts 101 total, 4 integrated, 1 policy-only, and 96 not implemented. Temporary verification configuration was created and removed within HPCC. `git diff --check` — passed. No fresh-clone or PostgreSQL-backed restart recovery test was run in this cycle.

## Known limitations

- The traceability register is evidence for current narrow implementation slices, not overall acceptance.
- Strategy source metadata records asset suitability as unknown for the first two owner inventory strategies; HPCC signals preserve that as `UNVERIFIED` and must not be interpreted as executable trading approval.
- PostgreSQL persistence has only a local SQL-client adapter contract and mock-backed unit tests; no database connection or recovery run is claimed.
- No live broker, market-data, Hermes, Discord, or external MCP connectivity is established.
- No live financial order was used for testing.
