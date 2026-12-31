# HPCC–Hermes–Paperclip Binding

This document is the operational binding record for the HPCC runtime adapter. It separates the HPCC-owned binding contract from external Paperclip identity reconciliation so an unavailable credential cannot be mistaken for a completed integration.

## HPCC-owned implementation

`adapters/hermes/gateway-transport.ts` implements the installed Hermes gateway contract used by the Paperclip Hermes adapter:

- `POST /v1/runs` starts a run with the HPCC prompt and context references.
- `GET /v1/runs/{id}` polls status, output, and usage until a terminal state.
- `POST /v1/runs/{id}/stop` terminates timed-out or failed runs.
- `GET /api/health`, then `GET /health`, verifies gateway health without dispatching work.
- Bearer authorization and an optional `X-Hermes-Session-Key` are sent by the transport.
- HTTP errors, missing run IDs, timeout, and failed terminal states fail closed.

`core/application/operational.ts` loads this adapter only when all required settings are present and the protected token file yields a token. A failed health check leaves the adapter disabled and records a runtime restriction; no task is dispatched through an unhealthy gateway.

## Configuration

The supported non-secret settings are:

| Variable | Required together | Meaning |
|---|---:|---|
| `HPCC_HERMES_GATEWAY_ENDPOINT` | yes | Hermes gateway base URL; `/api` is normalized when present. |
| `HPCC_HERMES_GATEWAY_AUTH_FILE` | yes | Owner-managed JSON token store path; HPCC reads it at startup and never logs or copies the token. |
| `HPCC_HERMES_GATEWAY_SERVER_ID` | no | Token-store entry, default `hermes`. |

The repository contains only empty template values. The real token remains in its existing protected store and is not committed.

## External Paperclip binding boundary

The canonical HPCC registry contains 85 stable position IDs and records unresolved external bindings explicitly. Paperclip agent UUIDs, Hermes profile IDs, and Paperclip organization-level credentials are external facts and must be obtained from the supported Owner/admin authorization path. The existing bridge credential is insufficient for tenant-wide reconciliation and must not be reused as an organization credential. No identifiers are fabricated and no Paperclip database is accessed.

## Verification record

`tests/hermes-gateway-transport.test.ts` covers run creation and polling, timeout stop, and health fallback using an injected transport. These tests prove the HPCC-side contract and error handling; they do not claim production connectivity or validate a live Paperclip organization binding.

Final external activation requires an Owner-authorized Paperclip API credential or export containing the existing 85 agent records, followed by a controlled one-to-one reconciliation against `organizations/stratagem/registry/positions.yaml`.
