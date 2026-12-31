# Corrective Execution Report

Document: `ST-EXEC-DIR-20261229-002` (Revision 01)  
Execution date: 2026-12-30  
Scope: Paperclip–Hermes API communication recovery on the authoritative VPS

## 1. Incident findings

- Paperclip is the authoritative installation at `/home/uber/Apps/paperclip`.
- Hermes is the authoritative installation under `/root/.hermes`; the affected service is `hermes-gateway-coo.service`.
- Paperclip runs as user `uber`, binds to `127.0.0.1:3100`, and is publicly exposed only through `cloudflared-paperclip.service` at `https://paperclip.stratagemfinance.tech`.
- The Paperclip bridge environments discovered are `/etc/hermes/coo-paperclip.env` and `/root/.hermes/profiles/ceo/.env`.
- Before correction, that environment set `PAPERCLIP_API_URL` to the public Cloudflare URL `https://paperclip.stratagemfinance.tech/api`.
- Before correction, the CEO profile environment also set `PAPERCLIP_API_URL` to the same public Cloudflare URL.
- The Hermes task-bridge implementation normalizes this value and sends authenticated requests with the existing bearer credential.
- The reported public-path failure is consistent with unnecessary traversal through the Cloudflare security boundary. The exact Cloudflare 1010 event was not present in the local service journal, so the Cloudflare rule/event itself is not independently identified.

## 2. Verified root cause

The verified configuration defect was the COO Hermes bridge endpoint: it directed same-host Paperclip API traffic through the public Cloudflare hostname instead of Paperclip's supported host-local API listener. This created an avoidable public security-boundary dependency for agent-originated requests.

Evidence:

1. `/etc/hermes/coo-paperclip.env` contained the public URL before the change.
2. `paperclip.service` reports its API at `http://127.0.0.1:3100/api` and `server.bind` is `127.0.0.1`.
3. `cloudflared-paperclip.service` maps the public hostname to `http://127.0.0.1:3100`.
4. The Hermes bridge and Paperclip run on the same VPS, so `127.0.0.1:3100` is the correct private service boundary.
5. The existing task-bridge helper completed successfully against the corrected endpoint.

The application-level `403` returned for a company-wide issue-list probe is not evidence of a broken credential: Paperclip explicitly returned `Task bridge keys cannot use company-wide issue list APIs`, which is the intended scoped-key authorization boundary. The same helper's supported `list-assigned` operation succeeded before and after the endpoint correction.

## 3. Communication architecture

Original agent path:

`Hermes COO -> https://paperclip.stratagemfinance.tech/api -> Cloudflare tunnel -> 127.0.0.1:3100 -> Paperclip`

Corrected agent path:

`Hermes COO -> http://127.0.0.1:3100/api -> Paperclip`

The public path remains unchanged for Owner/browser access:

`Owner/browser -> Cloudflare -> https://paperclip.stratagemfinance.tech -> 127.0.0.1:3100 -> Paperclip`

## 4. Exact change record

Modified settings:

- File: `/etc/hermes/coo-paperclip.env`
- Setting: `PAPERCLIP_API_URL`
- Old value: `https://paperclip.stratagemfinance.tech/api`
- New value: `http://127.0.0.1:3100/api`

- File: `/root/.hermes/profiles/ceo/.env`
- Setting: `PAPERCLIP_API_URL`
- Old value: `https://paperclip.stratagemfinance.tech/api`
- New value: `http://127.0.0.1:3100/api`

Preserved original:

- `/etc/hermes/coo-paperclip.env.ST-EXEC-DIR-20261229-002.20261230T0435Z.bak`
- `/root/.hermes/profiles/ceo/.env.ST-EXEC-DIR-20261229-002.20261230T0445Z.bak`
- Permissions preserved as `0600`; backup is root-owned.

No application source, Paperclip data, Hermes profile, credential, Cloudflare configuration, tunnel, VPS, organization record, or GitHub workflow was modified.

## 5. Corrective action

1. Inventoried the authoritative Paperclip, Hermes, Cloudflare, service, process, and listener topology.
2. Preserved the original bridge environment file.
3. Changed only `PAPERCLIP_API_URL` in both existing bridge environments to the host-local Paperclip API.
4. Restarted only `hermes-gateway-coo.service` for the COO environment; the CEO profile reads its environment on the next existing run.
5. Verified both COO and CEO bridge helpers complete authenticated read-only operations.

## 6. Functional verification evidence

- `hermes-gateway-coo.service`: active after restart.
- `paperclip.service`: active.
- `cloudflared-paperclip.service`: active.
- Local Paperclip health: HTTP 200 at `http://127.0.0.1:3100/api/health`.
- Public Paperclip health: HTTP 200 at `https://paperclip.stratagemfinance.tech/api/health`.
- Live COO task-bridge `list-assigned`: completed authenticated read-only request.
- Live CEO task-bridge `list-assigned`: completed authenticated read-only request and returned STR-12 among the CEO's assigned issues.
- The existing bridge key remained in place and was not regenerated, revoked, or exposed.

## 7. Agent inventory and STR-12

Two existing Paperclip bridge environments were found: COO and CEO. No Paperclip agent records or Hermes profiles were created, removed, renamed, or remapped.

STR-12 was preserved. A read-only database check shows it remains `in_progress` and is assigned to the CEO agent (`4fd3546c-86c6-43ff-aa26-c48f52aefbc3`). The corrected CEO bridge can now read STR-12 and its existing interactions. One prior `request_confirmation` interaction remains pending for the CEO's existing run; accepting it is a consequential approval and was not performed without explicit approval for that specific card. Therefore an agent-originated STR-12 proposal submission was not performed and STR-12 was not marked complete. No manual proposal or status manipulation was used.

## 8. Acceptance reconciliation

| Criterion | Result |
|---|---|
| Root cause established | **Verified** for the endpoint misconfiguration; exact Cloudflare 1010 rule unavailable locally |
| Authenticated internal communication | **Verified operational** through the live task-bridge read |
| Authorized API requests | **Verified** for supported `list-assigned` and health checks |
| CEO proposal submission | **Blocked/not verified**; one existing CEO tool-approval card awaits explicit resolution |
| STR-12 recovery/completion | **Not completed**; issue remains `in_progress` and assigned to CEO |
| Affected integrations | **COO verified; only bridge found** |
| Existing inventory/profile mappings | **Preserved; no records or profiles changed** |
| Public Paperclip interface | **Operational, HTTP 200 health** |
| Public security protections | **Preserved; Cloudflare tunnel unchanged** |
| Authentication/authorization | **Preserved; scoped key and Paperclip permissions unchanged** |
| Unauthorized modifications | **Zero observed** |
| Unrelated service interruptions | **Zero observed; only authorized COO gateway restart** |
| Unresolved defects in authorized scope | **STR-12 submission remains pending; Cloudflare event evidence unavailable** |

## 9. Rollback

Restore either preserved environment backup over its corresponding file while preserving mode `0600`; restart only `hermes-gateway-coo.service` for the COO file. The backups contain the original public endpoints and no credential rotation is required.

## 10. Scope declaration

The executed change complied with the directive's authorized scope: it was narrow, reversible, authenticated, private, and limited to the demonstrated Paperclip–Hermes integration endpoint. No prohibited infrastructure, credential, hierarchy, profile, licensing tunnel, Cloudflare security, financial, GitHub Actions, or unrelated-service action was taken.
