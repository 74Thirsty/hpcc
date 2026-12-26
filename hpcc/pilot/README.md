# HPCC autonomous-trading pilot

This is an additive, local implementation slice under `pilot/`. It keeps HPCC's core provider-neutral while using Stratagem Trader as the first tenant/reference, because the current operational focus is Robinhood. The Robinhood-shaped adapter is an edge contract, not the architecture's identity. The existing Trader repository was used as a read-only reference and was not changed.

## Implemented in this pilot

- `src/context-compiler.ts`: deterministic hierarchy-first compilation, stable-ID deduplication, strict character budgeting, and inclusion/exclusion records. Only inherited hierarchy inputs may mark context mandatory; assignment context cannot upgrade its own authority.
- `src/governance.ts`: default-deny position, capability, jurisdiction, and approval checks. Broker/order/live-execution capabilities remain denied in this pilot.
- `src/sop-gate.ts`: provider-neutral SOP gate contract with identity equality, verified-snapshot requirement, exact APPROVED status, validity, exact action/tool scope, externally checked prerequisites, and deny-on-audit-failure semantics. Production registry/identity/prerequisite/audit ports are not wired.
- `src/secret-access.ts`: scoped secret lookup and SOPS JSON CLI adapter; no shell, bounded process output/time, generic errors, only one key path returned, and no inline `SOPS_AGE_KEY`. Catalog/identity/policy ports are not wired; actual SOPS decryption was not run.
- `src/delegation.ts`: delegation cannot exceed the source or recipient position's grants and jurisdiction.
- `src/workflow.ts`: prepares exactly one next position-bound workflow step, checks the authenticated position against the assignment and capability/jurisdiction grants, and forwards only explicitly allowlisted payload/output keys plus provenance-bearing compiled context. This is a tested preparation/planning contract; it does not invoke Hermes agents or provide durable workflow persistence.
- `src/risk-gate.ts`: entry-only N1–N4 model; maps the approved Stratagem policy schema into a generic policy shape, accounts for fees and pending cash, and denies incomplete/stale risk context. It does not import or copy the Trader's policy values. Management and exit policy are not implemented.
- `src/robinhood-adapter.ts`: normalized read-only provider port with exact account-binding and freshness checks. It has no network client or order method and has not been connected to an account.
- `src/order-lifecycle.ts`: explicit broker lifecycle and idempotency contracts tested with local fixtures; no order is sent.
- `src/execution-store.ts`: local append-only JSONL execution evidence journal with per-execution sequence checks. It is single-process pilot persistence, not a production database.
- `tests/`: unit and integration coverage across these contracts.

## Run

From this directory, run `npm test`. This uses Node's built-in test runner and type stripping; no package installation is required.

## Release status and non-goals

This is not ready for live-trading deployment. The pilot has no connected Robinhood client, real account observation, authenticated identity or SOP verifier, SOPS/age secret-delivery workflow, production persistence, concurrent-writer safety, scheduler, provider/model runtime, deployment configuration, or operational recovery drill. No credentials, brokerage calls, orders, external services, or production databases were accessed. No trades were submitted.

The current Trader supplies valuable domain requirements—N1–N4 risk checks, exact account binding, default-deny authorization, durable order states, idempotency, and evidence—but it is currently Robinhood-shaped. HPCC should retain these as tenant policy/adapter contracts, not hardwire Robinhood into core. The pilot's risk mapping is intentionally narrow: it only accepts the approved Stratagem N1–N4 schema and rejects unsupported non-zero overnight exposure rather than guessing semantics.

Before any production or live use, separately authorize and implement: (1) authenticated, least-privilege SOPS-backed secret delivery and verified identity, (2) an authoritative SOP/approval verifier, (3) production database transactions/locking and recovery, (4) broker adapter conformance and account-binding verification, (5) complete management/exit risk rules, (6) runtime/scheduler supervision and fault/reboot drills, and (7) independent security and integration acceptance. These are blockers, not implied follow-up authorization. No live execution permission is granted by this pilot.
