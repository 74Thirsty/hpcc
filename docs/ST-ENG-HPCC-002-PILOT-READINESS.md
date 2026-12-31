# HPCC pilot readiness pass — 2026-12-26

Status: local pilot tests pass; not ready for production or live trading.

## Scope

D2 work remained additive under `pilot/` in `/root/home/Apps/hpcc/hpcc`. Stratagem Trader was used as a read-only reference for Robinhood-oriented account boundaries, N1–N4 risk checks, default-deny authorization, order lifecycle/idempotency, and evidence. No files in the Trader repository were changed. No account data, broker tools, credentials, or external services were accessed; no orders were sent.

## Passes completed

1. Context-authority hardening: assignment/task context cannot declare itself mandatory. Added a regression test, observed it fail before implementation, then added the guard and updated the integration fixture.
2. Regression pass: ran the complete pilot suite after correcting the integration fixture.
3. Security/access implementation pass: inspected the Trader's SOP registry, SOP authorization helper, MCP dispatch, gateway, and execution bridge. Added a separate HPCC SOP gate and scoped SOPS/age secret-access contract with adversarial unit tests; actual production ports and SOPS runtime remain unconfigured.
4. Documentation/readiness pass: documented source patterns, necessary adaptations, and SOPS/identity/SOP release blockers in `docs/SECRETS-AND-ACCESS.md`; updated the pilot README.
5. Workflow-preparation pass: added a position-bound one-step preparation contract with narrow payload/output allowlists, compiled-context provenance, identity matching, capability/jurisdiction authorization, and fail-closed sequence/input handling. This planner does not execute agents or add durable workflow persistence.
6. Repository hygiene pass: ran whitespace validation; it passed. Confirmed there is no `sops` executable and no root `.sops.yaml` in this environment.

7. Journal concurrency hardening: added a failing regression test for two same-sequence terminal events racing in one process, then serialized append/validate operations per journal path. This closes the in-process race only; it is not cross-process or crash-safe persistence.
8. Robinhood snapshot validation: added regression coverage for null/malformed position rows and an invalid clock, observed the malformed-row failure, then hardened shape and clock validation so the adapter returns a controlled fail-closed error.
9. Workflow handoff hardening: added a regression test for a prototype-sensitive allowlisted key and observed it mutate the output object's prototype. The planner now defines copied keys as own data properties for both payload and prior outputs, deep-copies nested JSON-like data, and fails closed on cyclic/unsupported nested input.
10. Journal recovery hardening: added a read-only inspector that reports valid complete records, last valid byte offset, malformed/torn tail, and replay safety without repair. A TDD regression exposed that appending after a valid-but-unterminated JSON record concatenated the next record and corrupted JSONL; appends now refuse any journal the inspector marks unsafe, preserving the file byte-for-byte.
11. Capability classification hardening: replaced name-pattern-only acceptance with a small explicit pilot read-only capability catalog. Governance and delegation deny unregistered names even if caller/position grants claim them. This is deliberately not a production organization catalog.
12. Secret-source scoping: secret access now requires a configured root and checks canonical real paths so an outside path or symlink escape is rejected before the decryptor runs. This does not resolve deployment trust or filesystem time-of-check/time-of-use risks.
13. Reference synthesis: added `docs/STRATAGEM-AGENT-MANAGEMENT-REFERENCE.md` from read-only inspection of existing Trader agent-management code. It captures transferable concepts and limits without modifying the reference repository or importing Trader identities/policies into HPCC.

## Verification evidence

Command: `npm test` (run from `/root/home/Apps/hpcc/hpcc/pilot`)
Result: 73 tests, 73 passed, 0 failed, 0 skipped (Node built-in test runner; no package install).

Targeted regression: `node --experimental-strip-types --test tests/execution-store.test.ts` — 9 passed, 0 failed.
Targeted regression: `node --experimental-strip-types --test tests/robinhood-adapter.test.ts` — 6 passed, 0 failed.
Targeted regression: `node --experimental-strip-types --test tests/workflow.test.ts` — 8 passed, 0 failed.
Targeted regression: `node --experimental-strip-types --test tests/governance.test.ts tests/delegation.test.ts` — 16 passed, 0 failed.
Targeted regression: `node --experimental-strip-types --test tests/secret-access.test.ts` — 5 passed, 0 failed.

Whitespace check: Python scan of 15 changed pilot source/test and documentation files.
Result: 15 files checked, 0 trailing-whitespace lines. `git diff --check` passed for tracked diffs.

SOPS check: `sops` executable absent; root `.sops.yaml` absent. Decryption identity and recipient access were not tested because the required tooling/configuration was not present. No secrets were read or written.

Independent review: one delegate confirmed the pilot allowlist and canonical path/symlink checks match their tests, and identified a remaining path-swap race between `realpath` validation and SOPS opening the encrypted path (`pilot/src/secret-access.ts:47-48`). Root path replacement is also untested. Do not treat this injected-port pilot helper as a production secrets boundary. A second delegate could not access the HPCC checkout's docs in its isolated environment; I independently verified the docs in this workspace with direct file reads, so that sub-review is incomplete rather than evidence that the documents are absent.

No TypeScript compiler/linter was available (`tsc` absent). Node's test runner strips TypeScript types; this is not a full static type-check or production build.

## Files changed in this pass

- `pilot/src/context-compiler.ts` — reject assignment-supplied mandatory authority.
- `pilot/tests/context-compiler.test.ts` — add mandatory-escalation regression test and treat assignment content as optional.
- `pilot/tests/integration.test.ts` — align the integration fixture with mandatory hierarchy versus optional task context.
- `pilot/src/sop-gate.ts` — fail-closed SOP/identity/scope/prerequisite/audit contract.
- `pilot/src/secret-access.ts` — scoped secret access plus SOPS JSON CLI adapter (not runtime-verified), now constrained to a canonical configured root.
- `pilot/tests/sop-gate.test.ts` and `pilot/tests/secret-access.test.ts` — new contract tests, including root traversal/symlink escape denial.
- `pilot/src/capability-catalog.ts` — explicit local pilot read-only capability catalog; not a production registry.
- `pilot/src/governance.ts`, `pilot/src/delegation.ts` and their tests — deny unregistered capability names.
- `pilot/src/workflow.ts` and `pilot/tests/workflow.test.ts` — add and test bounded, position-authorized single-step preparation.
- `pilot/src/execution-store.ts` and `pilot/tests/execution-store.test.ts` — serialize local journal appends within one process and test concurrent terminal-event race rejection.
- `pilot/src/robinhood-adapter.ts` and `pilot/tests/robinhood-adapter.test.ts` — harden malformed position and invalid clock handling for the read-only snapshot port.
- `pilot/README.md` — clarify Robinhood as the first tenant/reference, current contracts, and release blockers.
- `docs/SECRETS-AND-ACCESS.md` — findings and implementation/deployment contract.
- `docs/STRATAGEM-AGENT-MANAGEMENT-REFERENCE.md` — read-only synthesis of current Trader agent-management patterns, limits, and HPCC transfer notes.
- `docs/ST-ENG-HPCC-002-PILOT-READINESS.md` — this evidence/status report.

The pre-existing untracked `docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md` was left untouched. The full `pilot/` tree is additive and untracked; no commit, push, deployment, or synchronization was performed.

## Security and operational implications

The pilot remains explicitly unable to authorize live brokerage capabilities. The Robinhood adapter is a read-only injected interface and has not connected to Robinhood. N1–N4 evaluation is entry-only; exits/position-management rules are not implemented. The local JSONL journal is not cross-process safe and is not crash-atomic production persistence. There is no live runtime/scheduler, production provider integration, or recovery drill.

SOPS parity is a hard blocker. Do not introduce plaintext environment secrets, hardcoded credentials, or ad hoc secret storage as a workaround. The current system's approved policies are mapped by schema, not copied into HPCC core.

## Remaining release blockers

- Install/verify the authorized SOPS + age (or owner-authorized backend) workflow, recipients, decryption identity, secret scope, and deployment parity without exposing or replacing secrets.
- Implement a trustworthy identity and SOP/approval verifier; pilot authorization is not a substitute for the current Trader's authoritative SOP registry/gate.
- Implement production persistence with transaction/concurrency guarantees, durable checkpoints, replay/recovery, backups, and recovery drills.
- Establish broker adapter conformance and account binding against approved test environments; no credentials or live account were tested here.
- Complete and independently verify risk coverage for position management, exits, fees, pending orders, market-specific exposure, and freshness.
- Add runtime/provider/scheduler supervision, monitoring, outage/reboot behavior, and operational acceptance.
- Run a real TypeScript build/type-check and independent security/integration review in the configured project toolchain.

## Recovery

All changes are additive and confined to the listed pilot/documentation files. Recovery is to remove or restore only these exact additions/edits from the local working tree after preserving any desired evidence. Do not reset or clean the repository: it already contains unrelated untracked work. No deployment or external state needs rollback.

## Completion statement

The local pilot's test suite is verified green. Production readiness, cloud/local secret parity, live Robinhood connectivity, and autonomous live execution are not established. This report does not authorize deployment or trading.
