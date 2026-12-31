# HPCC

[![Repository](https://img.shields.io/badge/GitHub-74Thirsty%2Fhpcc-181717?logo=github)](https://github.com/74Thirsty/hpcc)
[![License](https://img.shields.io/github/license/74Thirsty/hpcc)](https://github.com/74Thirsty/hpcc/blob/main/LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/74Thirsty/hpcc)](https://github.com/74Thirsty/hpcc/commits/main)

HPCC (Hierarchical Progressive Context Compilation) is the canonical Stratagem application runtime. The Python package provides the required UV installation and startup interface; it launches the TypeScript runtime without shell interpolation.

## Status

Current local implementation includes the canonical runtime, progressive context compilation/loading/retrieval/validation, organization and governance authorization, 19 SOP workflow definitions with scheduler/executor/recovery, resource registries and routing, intelligence/knowledge services, 101 exact-ID strategy detectors with strategy-specific surveillance contracts, a contract-derived shared feature graph, durable alert lifecycle, temporal sequence CEP, adaptive surveillance cadence planning and bounded scheduled cycles, qualified-alert selective inference with relevant-only context compilation and model routing, alert qualification with explicit versioned verified fee-schedule resolution and Bayesian outcome tracking, durable simulated order/account lifecycle with reservations/reconciliation/recovery and position outcome feedback, deterministic replay/walk-forward validation, persistence contracts/adapters, injected-transport external adapters, and a local zero-dependency web command center.

These are local implementations and local test results only. Independent validation, end-to-end validation, execution capability and operational verification remain unestablished (0). No live broker, market-data feed, production database, external provider or deployment is configured or verified. Trading permissions and configurable restrictions are controlled only by Owner-populated `.env` settings; production deployment/cutover, GitHub Actions and interruption of existing services remain separately gated.

## Prerequisites

- Python 3.11 or newer
- UV
- Node.js 22 or newer

## Install

From this directory:

```bash
uv sync
npm ci
```

`uv sync` installs the project and the `hpcc` command. `npm ci` installs the TypeScript toolchain used by the runtime and test suite.

## Operational application

The canonical invocation is:

```bash
uv run hpcc
```

This starts the HPCC supervisor, composes the canonical runtime with the Stratagem domain and ASSE services, restores the durable operational checkpoint, runs recovery/monitoring ticks, and remains active until `SIGINT`, `SIGTERM`, or an unrecoverable startup failure. It does not synthesize market data, financial news, fills, broker connectivity, or model responses. Missing dependencies are reported as explicit runtime restrictions and affected workflows remain fail-closed.

The supervisor writes local operational checkpoints to `state/hpcc-operational.json` by default. Set `HPCC_STATE_FILE` to place this file elsewhere. The file contains operational metadata only; it is not a replacement for the configured durable database repositories.

At startup HPCC loads `.env` (or `HPCC_ENV_FILE`) without overriding variables supplied by the service manager, validates one typed application configuration snapshot, and passes that snapshot to the runtime. `.env.example` and `docs/TRADING-CONFIGURATION-POLICY.md` are the complete reviewed setting inventory. `DAILY_DRAWDOWN_LIMIT_PCT` is enforced from persisted brokerage-equity snapshots when a brokerage equity provider is wired; `0` means unlimited.

Set `HPCC_COMMAND_CENTER_TOKEN` to enable the authenticated Command Center on `127.0.0.1:8787` (override with `HPCC_COMMAND_CENTER_HOST` and `HPCC_COMMAND_CENTER_PORT`). Without the token, the application continues operating but reports that the Command Center is unavailable.

For a bounded local lifecycle probe, use `uv run hpcc --once --duration-ms 100`. This mode is for verification and is not the normal operating mode.

## Configuration validation and runtime initialization

Provide a JSON configuration file through `--config PATH` or `HPCC_CONFIG_FILE`. The file contains a tenant identifier, an organization graph, and context-source records. Mandatory context sources must be owner-approved. Keep secret values out of this file; integrations must obtain credentials through authorized secret access at their boundary.

```bash
uv run hpcc --check --config ./runtime-config.json
```

A successful check initializes the canonical application runtime and prints a minimal health record. It does not connect to a broker or place an order. Configuration failures exit non-zero without printing the configuration contents. Runtime health remains `DEGRADED` / `tradingReady: false` without persistence, verified market data and a verified brokerage integration.

## Web command center

`web/command-center.ts` exposes a local, zero-dependency Node HTTP command center bound to the canonical `HpccRuntime` with bearer authentication, sanitized snapshots and runtime-governed owner commands/interventions. See `web/README.md`. It is a local/non-production interface and does not enable live trading or deployment by itself.

## Local verification

```bash
npm run typecheck
npm test
npm run test:python
```

`npm test` runs the TypeScript local suite with Node's TypeScript stripping. Two opt-in PostgreSQL integration tests are skipped unless `HPCC_TEST_DATABASE_URL` is provided for an approved isolated test database; they are not production database evidence.

## Evidence and limitations

- `docs/IMPLEMENTATION-TRACEABILITY.md` — implementation status and current evidence.
- `docs/HPCC-ACCEPTANCE-CRITERIA.md` — acceptance criteria with evidence-based statuses.
- `docs/HPCC-REQUIREMENTS-REGISTRY.csv` — owner functional requirements and status.
- `docs/HPCC-STRATEGY-PARITY.csv` and `docs/HPCC-SURVEILLANCE-EVIDENCE.csv` — per-strategy local implementation and surveillance-contract evidence, preserving source caveats.
- Current local verification uses `scripts/verify-tests.sh`, invoked by `npm test`, to execute each non-empty TypeScript test file directly and aggregate individual results. It reports 170 files discovered, 165 executable suites, 5 zero-byte placeholders, 584 declared cases, 582 passed, 0 failed and 2 opt-in PostgreSQL cases skipped because `HPCC_TEST_DATABASE_URL` was unset. This is local verification only, not independent, E2E, execution-capability or operational acceptance.
- `docs/HPCC-SOURCE-TRACEABILITY.md` — source-to-destination inventory and disposition boundaries.

Some scaffold files under `organizations/stratagem/`, `schemas/`, `scripts/`, `docs/` and legacy `tests/` placeholders remain zero-byte and are not implementation evidence. External secret tooling (SOPS/age), live integrations and production persistence remain unverified or blocked as documented in the acceptance register.
