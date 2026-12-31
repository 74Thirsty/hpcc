# HPCC Production Activation Requirements

Status: configuration and integration contract; production activation is not performed by HPCC-EXD-20261231-005.

## Required configuration

The following values are required for a complete Owner configuration snapshot. Boolean values must be the literal `true` or `false`; percentages are `0`–`100`; `MAX_OPEN_POSITIONS` is a non-negative integer and `0` means unlimited.

- `TRADING_ENABLED`, `AUTONOMOUS_TRADING_ENABLED`
- `EQUITY_TRADING_ENABLED`, `OPTIONS_TRADING_ENABLED`, `CRYPTO_TRADING_ENABLED`, `FOREX_TRADING_ENABLED`, `FUTURES_TRADING_ENABLED`
- `SHORT_SELLING_ENABLED`, `MARGIN_TRADING_ENABLED`, `OVERNIGHT_POSITIONS_ENABLED`, `EXTENDED_HOURS_TRADING_ENABLED`
- `MAX_OPEN_POSITIONS`, `MAX_DAILY_LOSS_PCT`, `MAX_PER_TRADE_LOSS_PCT`, `MAX_AGGREGATE_LOSS_PCT`

The runtime can start in a safe, disabled envelope when no Owner trading settings are supplied. A partially supplied trading set is invalid and fails closed.

## Runtime configuration

Optional runtime settings have validated defaults: `HPCC_STATE_FILE`, `HPCC_TICK_INTERVAL_MS`, `HPCC_SURVEILLANCE_INTERVAL_MS`, `HPCC_MARKET_DATA_INTERVAL_MS`, `HPCC_COMMAND_CENTER_HOST`, `HPCC_COMMAND_CENTER_PORT`, `DAILY_DRAWDOWN_LIMIT_PCT`, `MAX_CAPITAL_ALLOCATION_PCT`, `MAX_POSITION_SIZE_PCT`, `MAX_POSITION_NOTIONAL`, `MAX_HOLDING_PERIOD_MINUTES`, and `HPCC_DAILY_ROLLOVER`.

`HPCC_CONFIG_FILE` (or `--config`) is required for a non-default tenant organization and context-source graph. Mandatory context sources must be Owner-approved. `HPCC_COMMAND_CENTER_TOKEN` is required to enable the authenticated local Command Center. `HPCC_ENV_FILE` selects a protected dotenv file; process/service-manager variables override file values.

## External integration activation

Brokerage MCP synchronization requires all of:

1. `HPCC_BROKERAGE_PROVIDER` and `HPCC_BROKERAGE_ACCOUNT_ID` identifying the approved provider/account.
2. `HPCC_BROKERAGE_MCP_SERVER_ID`, `HPCC_BROKERAGE_MCP_ENDPOINT`, and `HPCC_BROKERAGE_MCP_AUTH_FILE`.
3. An HTTPS MCP endpoint, an owner-managed JSON auth file readable by the runtime identity, and the required brokerage tools.
4. Optional `HPCC_BROKERAGE_TOOL_MAP_FILE` containing the eight required tool names (`accounts`, `portfolio`, `positions`, `orders`, `transactions`, `preview`, `submit`, `cancel`) and optional `replace`/`fees` names. The map is now validated and used by the runtime.
5. Provider health, account/portfolio/position/order/transaction reads, preview, submit, cancel, reconciliation, duplicate prevention, and interrupted-connection recovery verified in the approved controlled environment.

Market-data and model identifiers (`HPCC_MARKET_DATA_PROVIDER`, `HPCC_MARKET_DATA_MCP_SERVER_ID`, `HPCC_MARKET_DATA_MCP_ENDPOINT`, `HPCC_MODEL_PROVIDER`, and `HPCC_MODEL_ID`) are configuration selectors. Their credentials and transports are not present in this repository; the corresponding provider/MCP adapters accept injected transports and are locally contract-tested. Live provider wiring requires a separately approved adapter/endpoint and credentials.

PostgreSQL integration tests use only `HPCC_TEST_DATABASE_URL` against an isolated test database. There is no supported production `HPCC_DATABASE_URL` setting in the current runtime. Production persistence wiring must be supplied through the approved repository adapter/configuration boundary; no production database was accessed.

## Secret and activation controls

Credentials must be provisioned through the approved secret store or owner-managed auth file, never committed to `.env`, `.env.example`, runtime JSON, logs, or command arguments. SOPS/age identity, recipients, encrypted secret documents, trusted runtime identity, broker authorization, market-data access, model-provider access, production database access, and deployment approval are separate activation prerequisites. None are asserted by local tests.

Activation order is: validate the environment snapshot; validate the tenant/context graph; verify secret identity and endpoint health; read and reconcile account state; verify market-data and model health; run controlled no-side-effect broker checks; obtain the separately required execution authorization; then perform any production cutover under its own authorization.
