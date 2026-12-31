# HPCC-EXD-20261231-007 Correction Report

Status: corrected locally; external production acceptance remains blocked where the evidence boundary is explicit.

## Repository and VPS baseline

- Repository: `74Thirsty/hpcc`
- Branch: `main` only
- Audited repository baseline: `8933b3cdd0056998944dea389ff77debd628c847`
- Hermes service: `hermes-gateway.service`, user service, active under PID 816
- Hermes listener: `127.0.0.1:9121`
- Hermes state at inspection: `active_agents=1`, `active_work=null`, session store `ok`
- HPCC was audited from the repository checkout; no HPCC production deployment or service restart was performed.

## Commit audit

### `3f46e95` — canonical organization

Added the canonical Stratagem registry and loaded it when no HPCC config file is supplied. This introduced no execution timeout, scheduler, worker pool, semaphore, retry loop, or Hermes dispatch path. The 85-position graph remains preserved and validated.

### `760aaab` — Hermes runtime wiring

Added the HPCC Hermes adapter, protected token-file loading, health gating, and `/v1/runs` transport. One unauthorized architectural restriction was confirmed: `gateway-transport.ts` introduced `timeoutMs ?? 600_000`, a fixed 600-second execution deadline followed by a stop request. That behavior was removed.

The commit added an HPCC runtime adapter boundary, but code inspection found no HPCC fan-out scheduler, duplicate dispatch loop, concurrency limit, retry storm, or execution-slot registry. The existing Paperclip-to-Hermes activity is external to this repository and was not modified.

### `2ead8ae` — multiplexed profile routing

Corrected routing to `/p/{profile}/v1`, preserved the existing adapter boundary, added idempotency headers, and added route tests. No concurrency limit or timeout was introduced by this commit. The idempotency header uses `correlationId` and falls back to `assignmentId`, preventing the same assignment key from being submitted as an unrelated request at the Hermes API boundary.

## Live execution evidence

The current Hermes state contains no active work record (`active_work=null`). The service reports one active gateway agent, not an HPCC assignment slot. No active HPCC execution was found.

Between 20:59 and 21:02 UTC, Hermes recorded ten Paperclip-originated execution sessions. Each was an `Exec approval text prompt` event and failed with:

`API server uses HTTP request/response, not send()`

The ten affected agents were Vyper Developer, DevOps Engineer, Publishing Specialist, Application Security Engineer, Security Systems Specialist, Head of Finance, Account Reconciliation Specialist, Physicist, Linux Systems Engineer, and Gaming Research Analyst. Their records each contain one Paperclip company/agent/run session. No duplicate run ID was observed in the extracted records.

Between 21:04 and 21:06 UTC, ten corresponding tool-terminal approval waits ended after approximately 300.76–301.84 seconds with the message that the command was blocked without user response. This is Hermes' interactive approval wait, not the removed HPCC 600-second timeout.

### Verified root cause

The evidence supports an interactive approval/transport incompatibility: Paperclip-originated Hermes work attempted to send an approval prompt through an API-server profile whose transport is request/response-only. The resulting failed prompts and approximately 301-second approval waits explain the observed capacity pressure. The evidence does not support a claim that HPCC itself exhausted a concurrency semaphore or leaked an execution slot.

## Corrective changes

- Removed `timeoutMs` and the `600_000` default from `adapters/hermes/gateway-transport.ts`.
- Changed gateway polling to continue until Hermes reports a terminal state; no replacement execution deadline was introduced.
- Retained explicit stop cleanup only when a post-create polling/transport failure occurs.
- Added a concurrent assignment regression proving distinct idempotency keys and completion for both assignments.
- Retained failure-cleanup coverage proving a created run receives a stop request after polling failure.
- Updated binding and acceptance documentation so it no longer describes timeout cancellation as HPCC transport behavior.
- Preserved the canonical 85-position registry and did not modify Paperclip, Hermes files, service configuration, credentials, or running tasks.

## Validation

- `npm run typecheck`: passed
- `git diff --check`: passed
- `npm test`: 608 discovered, 606 passed, 0 failed, 2 skipped, 0 not executed
- Focused gateway tests are included in that suite, including concurrent idempotency and failure cleanup.
- Live Hermes service remained active throughout inspection; no restart was performed.
- Controlled live run evidence from the prior gateway correction remains a non-financial CEO create/poll/completion smoke test. It does not establish Paperclip's 85-agent binding or production concurrency acceptance.

## Remaining acceptance boundaries

- Paperclip's 85 existing agent UUIDs and Owner-level roster authentication remain externally blocked; no agent records were fabricated or recreated.
- The Paperclip/Hermes `send()` incompatibility is evidenced in Hermes logs, but correcting the external Paperclip adapter or Hermes service contract requires the authorized external integration boundary and was not changed here.
- Production concurrency acceptance, slot-release proof under Paperclip load, and end-to-end 85-agent execution remain unverified. The report therefore does not declare full HPCC or organizational integration complete.
