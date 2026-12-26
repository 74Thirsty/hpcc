# HPCC

HPCC (Hierarchical Progressive Context Compilation) is the canonical Stratagem application runtime. The Python package provides the required UV installation and startup interface; it launches the TypeScript runtime without shell interpolation.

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

A successful check initializes the canonical application runtime and prints a minimal health record. It does not connect to a broker or place an order. Configuration failures exit non-zero without printing the configuration contents.

The current command is an initialization/validation surface, not a claim that the full autonomous trading application is complete. Production, brokerage, persistence and strategy execution remain subject to their implemented integration and acceptance evidence.

## Local verification

```bash
npm test
npm run typecheck
npm run test:python
```
