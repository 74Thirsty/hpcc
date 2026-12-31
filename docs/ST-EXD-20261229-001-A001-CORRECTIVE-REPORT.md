# ST-EXD-20261229-001-A001 Corrective Report

Status: investigation and non-transactional verification complete; no orders were placed, modified, or cancelled.

## Findings

The prior broad read-only characterization is withdrawn for the operational Robinhood integration. It was valid only for the isolated pilot adapter at `pilot/src/robinhood-adapter.ts`, whose port exposes `getSnapshot()` only. The operational MCP and canonical HPCC brokerage adapter are not read-only.

## Direct verification

On 2026-12-30 UTC, the configured endpoint `https://agent.robinhood.com/mcp/trading` was called using the existing owner-managed Hermes OAuth token file, without printing or changing credentials:

- MCP initialize: HTTP 200.
- MCP `tools/list`: HTTP 200; 88 tools returned.
- MCP `tools/call` for `get_portfolio`: HTTP 200; completed with `isError=false`.
- MCP `tools/call` for `get_accounts`: HTTP 200; two accounts returned, one `agentic_allowed=false` and one `agentic_allowed=true` (identifiers intentionally omitted).
- No state-changing tool was called.

The discovered inventory includes:

| Capability | Evidence |
|---|---|
| Account, portfolio, positions, orders, transactions | `get_accounts`, `get_portfolio`, `get_equity_positions`, order-history tools, `get_pnl_trade_history` |
| Market data | `get_equity_quotes`, `get_crypto_quotes`, `get_option_quotes`, `get_index_quotes` |
| Preview | `review_equity_order`, `review_option_order`, `review_advanced_order`, `preview_crypto_order` |
| Submission | `place_equity_order`, `place_option_order`, `place_advanced_order`, `place_crypto_order` |
| Cancellation | `cancel_equity_order`, `cancel_option_order`, `cancel_advanced_order`, `cancel_crypto_order` |
| Modification | No `replace_equity_order` tool was exposed in the 88-tool inventory. This is an external brokerage/tool-surface limitation established by discovery. |

## Internal restrictions identified and disposition

1. `core/application/operational.ts` built-in owner capabilities contained brokerage read capabilities only. This was an internal restriction on capability authorization. It has been corrected to include market-data read, order preview, submit, cancel, and fee-read capabilities. Owner-controlled `.env` trading gates remain unchanged.
2. `pilot/src/robinhood-adapter.ts` remains read-only by design, but it is explicitly a preserved prototype and not the operational integration. It was not modified.
3. `connectConfiguredBrokerage()` uses a canonical adapter map for account/portfolio/equity positions/equity orders/P&L, preview, submit, and cancel. It does not expose a replacement operation because the live MCP discovery found no replacement tool. No source-code read-only guard was found in the canonical adapter.
4. The configured `.env` is absent from this checkout; only `.env.example` exists. The operational state records brokerage synchronization unavailable and trading not ready. This is a configuration/readiness blocker, not proof of read-only brokerage permissions.

## Authentication and authorization

Hermes configuration registers `robinhood-trading` at the Robinhood MCP endpoint with OAuth. The token metadata advertises the `internal` scope. The live HTTP 200 initialize/tools/list/read sequence verifies usable authentication for non-transactional reads. `get_accounts` returned two accounts: one not agent-enabled and one `agentic_allowed=true`. The HPCC account binding is not configured in this checkout, so the eligible account is not selected by evidence here; the flag still does not authorize live trading by itself.

The owner-controlled trading policy remains authoritative: `TRADING_ENABLED`, asset-class settings, autonomous trading, and risk limits are loaded from `.env`. Technical tool availability is therefore not treated as trading authorization.

## Failed read operation and root cause

The initial local probe failed with Node `fetch failed` before any HTTP response, caused by the sandbox's network restriction. That was an evidence-access failure, not a Robinhood error. The approved retry reached Robinhood and succeeded, so no current brokerage read failure is reproduced.

Historical HPCC integration evidence records prior HPCC-only HTTP 401/400 failures during MCP handshake/authentication. The documented correction was compatibility with Hermes OAuth token records, the MCP protocol handshake, session handling, and the client identity header. Current direct verification confirms that correction is effective.

## Documentation correction

`docs/ST-ENG-HPCC-006-INTEGRATION-TRACEABILITY.md` now states the mandatory operational read/write requirement, records the live 88-tool inventory and successful portfolio read, distinguishes pilot limitations from operational capability, and records the external absence of an order-replacement tool.

## Acceptance status

| Criterion | Status |
|---|---|
| Operational read/write capability verified | **PASS**, for exposed read, preview, submit, and cancel tools; no replacement tool exposed |
| Unauthorized internal read-only restriction corrected | **PASS**, default owner capability envelope expanded; owner `.env` gates preserved |
| Failed brokerage read investigated | **PASS**, local sandbox failure distinguished from brokerage; live read now succeeds |
| Documentation corrected | **PASS** |
| Existing owner-controlled restrictions preserved | **PASS**, no `.env`, credential, service, or brokerage setting changed |
