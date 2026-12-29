# ST-ENG-HPCC-006 Integration Traceability

Status: active engineering record; no live trading or production cutover authorized.
Last updated: 2026-12-29 UTC.

## Read-only VPS inventory

| Resource | Evidence | HPCC disposition |
|---|---|---|
| Hermes | `/root/.hermes/config.yaml`, Hermes profiles, user gateway units | Preserve profiles and gateway. HPCC uses provider-neutral transports; no Hermes profile was created or moved. |
| Brokerage MCP | Existing `robinhood-trading` remote, `webull` stdio registration | Existing Hermes Robinhood OAuth was reauthorized in place. Hermes reports 88 tools; HPCC’s canonical transport now performs MCP initialize/initialized, discovers 88 tools, and completes read-only portfolio synchronization. No state-changing tool was called. |
| Market data | Existing `yahoo`, `yfinance`, Kraken and brokerage MCP registrations; legacy project data adapters inspected read-only | HPCC transport supports configured MCP data providers. No fabricated feed or duplicate service was created. |
| Model/agent runtime | Hermes model/provider configuration and existing profiles | Existing identity/profile structure preserved. HPCC continues to use injected Hermes/provider boundaries; no replacement profile was created. |
| PostgreSQL/Supabase | HPCC PostgreSQL/Supabase adapters and `database/schema.sql`; `pg_isready` found no response on `/var/run/postgresql:5433` | No database connection or migration was attempted. HPCC schema remains additive and tenant-scoped. |
| Discord | Hermes configuration contains Discord platform metadata, currently disabled | No outbound message or configuration change was made. |
| Paperclip | Installed local Paperclip files and user service definition | No Paperclip service or data was changed; no HPCC connector is assumed without an authorized endpoint. |

## Implementation evidence

- `adapters/integrations/mcp-http.ts` implements HTTPS JSON-RPC/SSE MCP transport with timeout, health, tool discovery, and secret-free failure messages.
- The transport accepts both Hermes’ top-level OAuth token record and keyed token stores, sends the MCP client identity header, performs the protocol handshake, and preserves the returned session identifier. This fixed the prior HPCC-only 401/400 failures without rotating or copying credentials.
- `adapters/integrations/brokerage.ts` implements canonical account/portfolio/position/order/transaction snapshot, preview, fee, submit, cancel, and reconciliation boundaries. Submission is explicitly tagged `controlled-sandbox`; HPCC does not infer live authorization from transport availability.
- Existing Hermes, provider, Supabase, and PostgreSQL contracts remain the canonical integration boundaries.
- Existing trading configuration, daily drawdown, order lifecycle, and runtime recovery remain fail-closed when external prerequisites are unavailable.

## Verification log

| Time (UTC) | Check | Result |
|---|---|---|
| 2026-12-29 | `npm run typecheck` | PASS |
| 2026-12-29 | adapter, broker, and MCP registry tests | PASS, 3 suites |
| 2026-12-29 | Hermes `mcp test robinhood-trading` | PASS: authenticated; 88 tools discovered |
| 2026-12-29 | HPCC canonical Robinhood `tools/list` | PASS: 88 tools; account and portfolio tools present |
| 2026-12-29 | HPCC canonical Robinhood `get_portfolio` | PASS: read-only call completed; no order/preview/cancel call made |
| 2026-12-29 | PostgreSQL readiness | BLOCKED: no response on discovered local socket |
| 2026-12-29 | live market/model/news calls | NOT RUN; no verified authorized live endpoint was available |

## Required owner actions

1. Keep the existing Hermes Robinhood token store readable by the HPCC service account; HPCC references `/root/.hermes/mcp-tokens/robinhood-trading.json` and does not copy credentials.
2. Provide an isolated HPCC PostgreSQL/Supabase endpoint and migration authorization.
3. Confirm the authorized market-data/news provider endpoints and model/Hermes transport scope.
4. After those prerequisites, run read-only account/data/model checks, then controlled sandbox lifecycle verification. Live trading and cutover remain separate owner decisions.
