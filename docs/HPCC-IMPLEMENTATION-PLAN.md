# HPCC Dependency-Ordered Implementation Plan

Status: dependency-ordered plan under the Owner Directive “HPCC ARCHITECTURAL RATIFICATION & IMPLEMENTATION AUTHORIZATION” supplied 2026-12-26. Routine engineering implementation and local, non-production testing are authorized continuously within this plan. Live trading, production deployment/cutover, GitHub Actions, source retirement without approval and interruption of existing services remain prohibited.

## Phase 0 — Ratified provenance and source ledger

Dependencies: none. Work: record the owner directives/amendments; reconcile source and target snapshots without changing or synchronizing them; maintain the 44-row owner-approved seed FR registry plus the 101-strategy sub-ledger; expand the denominator when semantic review discovers additional atomic behavior. Tech-site findings are restricted to `TECH-SITE-AGENT-MANAGEMENT-REFERENCE.md` as research input; application functionality is excluded. Exit: every active FR/AC/step has provenance or is explicitly unresolved, and component dispositions link to evidence. The canonical registry exists; full atomic source expansion remains in progress.

## Phase 1 — Canonical contracts and tenant/position model

Dependencies: Phase 0. Define stable organization, department, position, persona-binding, authority-source/version, directive/assignment, capability and evidence contracts. Canonical implementation has started in `core/organization/registry.ts` with duplicate-ID, dangling-parent, cycle and jurisdiction validation plus root-to-position lineage resolution; `tests/organization.test.ts` verifies these cases. Extend the contract with schema validation and source authority after failing tests establish behavior. No concrete Stratagem positions are invented pending exact source mapping. Exit: contract tests prove identity uniqueness, hierarchy validity, no implicit authority inheritance and domain-neutral dependencies.

## Phase 2 — Trusted governance and context resolution

Dependencies: Phase 1. Build trusted identity/authority resolution, source status/precedence, jurisdiction, default-deny capability policy, SOP/approval proof, provenance and conflict handling. Build progressive dependency retrieval and mandatory-governance retention. Exit: adversarial tests deny forged identity, stale/revoked sources, cross-tenant requests and unregistered capabilities; context records include source/version and exclusion reasons.

## Phase 3 — Persistence and lifecycle kernel

Dependencies: Phase 1. Define provider-independent repository/event contracts; implement PostgreSQL/Supabase adapter, durable assignments, authorization decisions, compiled-context manifests, delegation, state transitions, idempotency, checkpoints and recovery. Exit: multi-process concurrency, fault injection, restart/replay, backup and recovery accepted against recorded RTO/RPO and retention targets; raw evidence is retained.

## Phase 4 — Runtime and provider adapter conformance

Dependencies: Phases 2–3. Implement replaceable Hermes/model/MCP/persistence/communication adapters only after contracts exist. Establish SOPS/age recipient and scoped identity parity without reading or disclosing secret values. Exit: independent adapter contract suite passes; all capability calls cross authorization and audit gates; no live consequential actions.

## Phase 5 — Stratagem organization and departmental package

Dependencies: Phases 1–4 and D-03/D-10. Map executive, finance/trading, engineering, legal, cybersecurity, publishing, gaming, accounting and tax positions, jurisdictions, governing sources and service boundaries. Import no source persona identity as authority. External services remain adapters. Exit: every source requirement has destination/disposition; each department's authoritative owner validates its inventory; no department is represented as integrated on documentation alone.

## Phase 6 — Trading capability parity, strategy by strategy

Dependencies: Phase 5. Establish the owner-ratified 101-item strategy set and ASSE contracts; classify source state separately as document claim, code evidence, active index, gate/dependency, test status and risk/execution relationship. Implement a single contract-derived shared computational dependency graph, incremental features, event-driven subscriptions, adaptive scheduling and stateful alert/CEP lifecycle before strategy-by-strategy expansion. Implement each source strategy with its own detector and required data, cost model, ranking, probability, risk, execution boundary and evidence; selectively invoke models only for qualified tasks and compile relevant HPCC context. Maintain independent risk veto. Exit: all 101 IDs are machine-readable, detected, evaluable and testable with frozen fixtures, missing-data, replay/walk-forward and negative tests as applicable, provenance and integrated alerts; operational coverage and performance metrics are evidenced; live broker activation remains separately prohibited absent separate authorization.

## Phase 7 — Non-trading departmental and external system parity

Dependencies: Phase 5 and department inventories/contracts. Integrate in-scope finance/accounting/tax, legal, cybersecurity, publishing, gaming, Discord and other required application services only via reviewed, least-privilege interfaces. Exit: adapter contract and scoped end-to-end evidence per in-scope capability; unavailable or unauthorized items remain explicit pending exceptions.

## Phase 8 — Measurement, security validation and production acceptance

Dependencies: all previous phases. Establish frozen source baseline; compare actual token use against the existing-system baseline and meet the owner-ratified minimum 70% context-token-overhead reduction without loss of functionality, governance or validated decision accuracy. Measure cost, latency, quality, governance retention, delegation reliability, durability and recovery. Conduct independent security and integration review in authorized non-production environments. Exit: all acceptance criteria pass and evidence is reproducible; any production deployment/cutover still requires separate owner authorization.

## Recovery and preservation

Keep `/root/home/Apps/stratagem-trader` read-only and preserve its observed state. Preserve the original `pilot/` tree unchanged as a provenance snapshot, but use `/root/home/Apps/hpcc/hpcc/` as the only active implementation. Integrate useful prototype behavior directly into canonical modules; no separate pilot edits, test suite expansion, registry, runtime or architecture. No destructive rename/delete/retirement. Every canonical integration needs a requirement link, exact source/prototype provenance, failing test, and recovery path. If source/target divergence or provenance is ambiguous, record the item as unresolved and continue independent authorized work without reverting to a parallel implementation.
