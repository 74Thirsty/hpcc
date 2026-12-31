# HPCC–Hermes–Paperclip Binding

This document is the operational binding record for the HPCC runtime adapter. It separates the HPCC-owned binding contract from external Paperclip identity reconciliation so an unavailable credential cannot be mistaken for a completed integration.

## HPCC-owned implementation

`adapters/hermes/gateway-transport.ts` implements the installed Hermes gateway contract used by the Paperclip Hermes adapter:

- `POST /v1/runs` starts a run with the HPCC prompt and context references relative to the configured API base.
- `GET /v1/runs/{id}` polls status, output, and usage until a terminal state.
- `POST /v1/runs/{id}/stop` terminates a run after a transport failure while polling.
- `GET /api/health`, then `GET /health`, verifies gateway health without dispatching work; an API base ending in `/api` uses its relative `/health` route.
- Bearer authorization and an optional `X-Hermes-Session-Key` are sent by the transport.
- HTTP errors, missing run IDs, and failed terminal states fail closed. The gateway transport does not impose an execution deadline; terminal state is determined by Hermes, and an interrupted poll attempts explicit run cleanup.

`core/application/operational.ts` loads this adapter only when all required settings are present and the protected token file yields a token. A failed health check leaves the adapter disabled and records a runtime restriction; no task is dispatched through an unhealthy gateway.

## Configuration

The supported non-secret settings are:

| Variable | Required together | Meaning |
|---|---:|---|
| `HPCC_HERMES_GATEWAY_ENDPOINT` | yes | Hermes gateway base URL. Dashboard root/chat URLs on port 9119 map to `/api`; an explicit `/api` path is preserved. |
| `HPCC_HERMES_GATEWAY_PROFILE_ENDPOINT_TEMPLATE` | no | Optional multiplexed profile base, for example `http://127.0.0.1:9121/p/{profile}/v1`; `{profile}` is replaced by the HPCC position ID. |
| `HPCC_HERMES_GATEWAY_AUTH_FILE` | yes | Owner-managed JSON token store path; HPCC reads it at startup and never logs or copies the token. |
| `HPCC_HERMES_GATEWAY_SERVER_ID` | no | Token-store entry, default `hermes`. |

The repository contains only empty template values. The real token remains in its existing protected store and is not committed. Dashboard root/chat URLs on port `9119` are normalized to `/api`; an explicit `/api` path is preserved, so the actual request is `/api/v1/runs`. Multiplexed profile bases ending in `/v1` receive `/runs`, `/runs/{id}`, and `/runs/{id}/stop`.

## Paperclip Owner authentication step

Paperclip documents `GET /api/companies/{companyId}/agents` as the company roster endpoint. It requires an authenticated board user or an unrestricted board API key with company access. The existing task-bridge key is intentionally insufficient for this operation.

The required Owner interaction is:

1. Sign in to the Paperclip UI as the Stratagem Owner/admin board user.
2. Create a board API key through the supported `POST /api/board-api-keys` flow with no `companyId`, `lockedProfile`, or action/channel scopes. Paperclip shows the full value only once.
3. Place that key in the existing protected secret store used by the authorized reconciliation process, then provide only the protected file/reference location to HPCC.

HPCC can then read `GET /api/companies/79e651c2-1ea5-47d2-b4b3-f1d26686c094/agents`, compare records by stable position/name, and reconcile Hermes profile bindings without creating duplicates. The key must not be pasted into chat, committed, logged, or reused as an agent task-bridge key.

## External Paperclip binding boundary

The canonical HPCC registry contains 85 stable position IDs and records unresolved external bindings explicitly. Paperclip agent UUIDs, Hermes profile IDs, and Paperclip organization-level credentials are external facts and must be obtained from the supported Owner/admin authorization path. The existing bridge credential is insufficient for tenant-wide reconciliation and must not be reused as an organization credential. No identifiers are fabricated and no Paperclip database is accessed.

## Verification record

`tests/hermes-gateway-transport.test.ts` covers run creation and polling, post-create failure cleanup, concurrent idempotency keys, health fallback, dashboard mapping, and multiplexed profile routing using injected transports. A host-context CEO smoke run also verified the live create/poll lifecycle without tools or financial side effects. These checks do not validate a live Paperclip organization binding.

Final external activation requires the Owner-authorized board key or an Owner-provided export containing the existing 85 agent records, followed by a controlled one-to-one reconciliation against `organizations/stratagem/registry/positions.yaml`.
