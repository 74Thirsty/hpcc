# HPCC

HPCC (Hierarchical Progressive Context Compilation) is the canonical Stratagem application runtime. The Python package provides the required UV installation and startup interface; it launches the TypeScript runtime without shell interpolation.

## Status

Current local implementation includes the canonical runtime, progressive context compilation/loading/retrieval/validation, organization and governance authorization, 19 SOP workflow definitions with scheduler/executor/recovery, resource registries and routing, intelligence/knowledge services, 101 exact-ID strategy detectors with strategy-specific surveillance contracts, a contract-derived shared feature graph, durable alert lifecycle, temporal sequence CEP, adaptive surveillance cadence planning and bounded scheduled cycles, qualified-alert selective inference with relevant-only context compilation and model routing, alert qualification with explicit versioned verified fee-schedule resolution and Bayesian outcome tracking, durable simulated order/account lifecycle with reservations/reconciliation/recovery and position outcome feedback, deterministic replay/walk-forward validation, persistence contracts/adapters, injected-transport external adapters, and a local zero-dependency web command center.

These are local implementations and local test results only. Independent validation, end-to-end validation, execution capability and operational verification remain unestablished (0). No live broker, market-data feed, production database, external provider or deployment is configured or verified. Live trading, production deployment/cutover, GitHub Actions and interruption of existing services remain prohibited without separate owner authorization.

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
- Current local verification uses `scripts/verify-tests.sh`, invoked by `npm test`, to execute each non-empty TypeScript test file directly and aggregate individual results. It reports 169 files discovered, 164 executable suites, 5 zero-byte placeholders, 581 declared cases, 579 passed, 0 failed and 2 opt-in PostgreSQL cases skipped because `HPCC_TEST_DATABASE_URL` was unset. This is local verification only, not independent, E2E, execution-capability or operational acceptance.
- `docs/HPCC-SOURCE-TRACEABILITY.md` — source-to-destination inventory and disposition boundaries.

Some scaffold files under `organizations/stratagem/`, `schemas/`, `scripts/`, `docs/` and legacy `tests/` placeholders remain zero-byte and are not implementation evidence. External secret tooling (SOPS/age), live integrations and production persistence remain unverified or blocked as documented in the acceptance register.
