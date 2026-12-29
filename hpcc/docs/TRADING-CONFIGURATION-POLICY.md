# Owner-Controlled Trading Configuration Policy

Status: Active application policy under HPCC-ENG-CONFIG-001 and amendments A001–A005.

## Authority and interpretation

The production `.env` is the sole source of Owner-configurable trading permissions, restrictions, limits, and standing authorizations. `.env.example` is a review template—not a second authority or production source—and documents the complete current variable inventory, proposed example values, accepted types, effects, and interactions. The Owner determines production values in the protected operational configuration.

Policies, SOPs, agent instructions, workflows, registries, and source-code constants do not independently define, duplicate, override, or add Owner-configurable trading settings. They reference the corresponding environment variable. A true permission is standing Owner authorization within that setting's scope and does not require redundant per-trade Owner approval. A false value denies that activity; an already-running runtime keeps its immutable snapshot until that runtime is restarted/recreated and loads the updated environment. Missing or invalid required values are configuration errors, never defaults.

`MAX_OPEN_POSITIONS=0` means unlimited positions. Positive integer values cap simultaneous open positions; pending submissions reserve capacity. Loss values are percentages of account equity supplied by the trusted risk-exposure service. Daily loss denies new risk at or above its configured ceiling; proposed-trade loss must not exceed its ceiling; existing aggregate open risk plus proposed risk must not exceed the aggregate ceiling.

## Supported environment inventory

The typed loader in `core/application/config.ts` validates these settings at application initialization. Percentages are numeric percentage points; milliseconds and minutes use their namesake units; `0` means unlimited for maxima.

| Setting | Accepted value | Effect |
|---|---|---|
| `TRADING_ENABLED`, `AUTONOMOUS_TRADING_ENABLED`, asset-class permissions, `SHORT_SELLING_ENABLED`, `MARGIN_TRADING_ENABLED`, `OVERNIGHT_POSITIONS_ENABLED`, `EXTENDED_HOURS_TRADING_ENABLED` | `true` or `false` | Explicit execution permission gates. |
| `MAX_OPEN_POSITIONS` | non-negative safe integer | Simultaneous open-position maximum; `0` unlimited. |
| `MAX_DAILY_LOSS_PCT`, `MAX_PER_TRADE_LOSS_PCT`, `MAX_AGGREGATE_LOSS_PCT` | `0`–`100` | Trusted exposure ceilings; `0` unlimited. |
| `DAILY_DRAWDOWN_LIMIT_PCT` | `0`–`100` | Portfolio-wide brokerage-equity drawdown stop; `0` unlimited. |
| `HPCC_DAILY_ROLLOVER` | `HH:MM` UTC | Daily drawdown baseline rollover. |
| `MAX_CAPITAL_ALLOCATION_PCT`, `MAX_POSITION_SIZE_PCT` | `0`–`100` | Owner capital and sizing maxima; `0` unlimited. |
| `MAX_POSITION_NOTIONAL`, `MAX_HOLDING_PERIOD_MINUTES` | non-negative number | Notional currency and holding-period maxima; `0` unlimited. |
| `HPCC_STATE_FILE`, `HPCC_TICK_INTERVAL_MS`, `HPCC_SURVEILLANCE_INTERVAL_MS`, `HPCC_MARKET_DATA_INTERVAL_MS` | path / positive integer | Durable state path and runtime cadence. |
| `HPCC_COMMAND_CENTER_HOST`, `HPCC_COMMAND_CENTER_PORT` | host / positive integer | Authenticated local command-center binding. |
| `HPCC_BROKERAGE_PROVIDER`, `HPCC_BROKERAGE_ACCOUNT_ID`, `HPCC_MARKET_DATA_PROVIDER`, `HPCC_MODEL_PROVIDER`, `HPCC_MODEL_ID`, MCP server/endpoint/auth-file/tool-map settings | optional identifiers/URLs/paths | Select configured integration providers/models and existing MCP registrations; credentials remain in the owning secret store. |

## Responsibility boundaries

The Owner-controlled configuration determines trading authority and configurable limits. This policy explains interpretation only. SOPs retain operational sequences and evidence requirements; they do not set independent trading permissions or numerical limits. Agents act within the loaded configuration and must not invent additional Owner approval steps.

Broker-imposed constraints, regulatory duties, authentication, identity and jurisdiction verification, order integrity, duplicate prevention, reconciliation, persistence, and operational safeguards remain independently enforceable. Such safeguards must not be used to silently replace an Owner-configurable permission with a different hardcoded policy.

## Configuration lifecycle and audit

The shared loader validates the complete supported inventory and returns a typed, frozen snapshot. It computes a deterministic configuration-version hash and sends value-free load/authorization events to the configured audit callback; secret/setting values are never included. Durable delivery and retention of that callback are deployment wiring and are not implied by an in-memory callback. The application excludes `.env` from Git. Agents/workflows do not write Owner settings; configuration updates are performed only by the Owner through the protected configuration workflow and take effect after the runtime loads a new snapshot.

Any previous active policy, SOP, registry, workflow, or source-code provision that independently set a permission, approval requirement, threshold, or limit is superseded by this policy and the corresponding `.env` variable. Historical records are retained only as historical evidence and have no current authority over the setting.
