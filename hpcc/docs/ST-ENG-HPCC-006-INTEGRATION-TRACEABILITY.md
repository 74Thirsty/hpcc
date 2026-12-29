# ST-ENG-HPCC-006 Integration Traceability

Status: active engineering record; no live trading or production cutover authorized.
Last updated: 2026-12-29 UTC.

## Read-only VPS inventory

| Resource | Evidence | HPCC disposition |
|---|---|---|
| Hermes | `/root/.hermes/config.yaml`, Hermes profiles, user gateway units | Preserve profiles and gateway. HPCC uses provider-neutral transports; no Hermes profile was created or moved. |
| Brokerage MCP | Existing `robinhood-trading` remote, `webull` stdio registration | HPCC now has a canonical HTTP/MCP transport and brokerage capability adapter. Robinhood tool discovery returned `token revoked` from the cached Opencode credential; no state-changing tool was called. |
| Market data | Existing `yahoo`, `yfinance`, Kraken and brokerage MCP registrations; legacy project data adapters inspected read-only | HPCC transport supports configured MCP data providers. No fabricated feed or duplicate service was created. |
| Model/agent runtime | Hermes model/provider configuration and existing profiles | Existing identity/profile structure preserved. HPCC continues to use injected Hermes/provider boundaries; no replacement profile was created. |
| PostgreSQL/Supabase | HPCC PostgreSQL/Supabase adapters and `database/schema.sql`; `pg_isready` found no response on `/var/run/postgresql:5433` | No database connection or migration was attempted. HPCC schema remains additive and tenant-scoped. |
| Discord | Hermes configuration contains Discord platform metadata, currently disabled | No outbound message or configuration change was made. |
| Paperclip | Installed local Paperclip files and user service definition | No Paperclip service or data was changed; no HPCC connector is assumed without an authorized endpoint. |

## Implementation evidence

- `adapters/integrations/mcp-http.ts` implements HTTPS JSON-RPC/SSE MCP transport with timeout, health, tool discovery, and secret-free failure messages.
- `adapters/integrations/brokerage.ts` implements canonical account/portfolio/position/order/transaction snapshot, preview, fee, submit, cancel, and reconciliation boundaries. Submission is explicitly tagged `controlled-sandbox`; HPCC does not infer live authorization from transport availability.
- Existing Hermes, provider, Supabase, and PostgreSQL contracts remain the canonical integration boundaries.
- Existing trading configuration, daily drawdown, order lifecycle, and runtime recovery remain fail-closed when external prerequisites are unavailable.

## Verification log

| Time (UTC) | Check | Result |
|---|---|---|
| 2026-12-29 | `npm run typecheck` | PASS |
| 2026-12-29 | adapter, broker, and MCP registry tests | PASS, 3 suites |
| 2026-12-29 | Robinhood `tools/list` via existing configured path | BLOCKED by remote `token revoked`; no order/preview/cancel call made |
| 2026-12-29 | PostgreSQL readiness | BLOCKED: no response on discovered local socket |
| 2026-12-29 | live market/model/news calls | NOT RUN; no verified authorized live endpoint was available |

## Required owner actions

1. Reauthorize the existing Robinhood MCP connection in its owning Opencode/Hermes account. Do not copy credentials into HPCC or commit them.
2. Provide an isolated HPCC PostgreSQL/Supabase endpoint and migration authorization.
3. Confirm the authorized market-data/news provider endpoints and model/Hermes transport scope.
4. After those prerequisites, run read-only account/data/model checks, then controlled sandbox lifecycle verification. Live trading and cutover remain separate owner decisions.
