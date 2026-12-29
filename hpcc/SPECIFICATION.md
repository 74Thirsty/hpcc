# HPCC Functional and Acceptance Specification

Status: Owner-ratified HPCC baseline, under the Owner Directive “HPCC ARCHITECTURAL RATIFICATION & IMPLEMENTATION AUTHORIZATION” supplied 2026-12-26. Routine engineering implementation and local, non-production testing are authorized continuously in dependency order. Production deployment/cutover, GitHub Actions and interruption of existing services remain separately gated. Trading permissions and configurable limits are governed only by `.env` through `docs/TRADING-CONFIGURATION-POLICY.md`; do not impose a separate per-trade Owner approval when the configured permission is enabled.

## 1. Purpose, scope and authority

HPCC shall provide a domain-neutral architecture for position-based organizations, hierarchical authority, progressive context compilation, governed capability invocation, durable execution lifecycle and measurable evidence. Stratagem Trader is the first reference tenant and the source of functional coverage requirements. The system shall account for every Stratagem capability; optimization is not scope reduction.

The current Stratagem repository is the functional scope source. The owner ratified HPCC as the unified synthesis of SHCA and PCC. Historical source documents retain their original status labels; this directive is the HPCC ratification authority and does not alter source history. Owner decisions in `docs/HPCC-OWNER-DECISIONS.md` must distinguish resolved architectural choices from remaining implementation details and separately gated operations. Trading permissions and configurable restrictions are controlled only by `.env`; permission values are not repeated in policies or SOPs.

## 2. Requirement conventions and evidence states

Requirement states: `PROPOSED` (this baseline), `OWNER-APPROVED`, `IMPLEMENTED`, `INTEGRATED`, `VERIFIED`, `PRODUCTION-ACCEPTED`, `BLOCKED`, or `NOT-ASSESSED`. These states are not interchangeable. Each requirement must link source authority, implementation path, integration path, test/operational evidence, and an owner-approved exception if not fulfilled. The canonical 44-row seed requirement registry is `docs/HPCC-REQUIREMENTS-REGISTRY.csv`; it records exact owner-directive provenance, Stratagem source paths where functionality is involved, linked acceptance IDs, and evidence status. Expand rows into atomic capabilities as the source semantic audit proceeds; do not shrink the scope silently. The 101-strategy sub-ledger remains separate and linked.

Migration dispositions: `Reimplemented`, `Reused`, `Consolidated`, `Superseded`, `Pending`, `Proposed retirement`. Only an owner-approved and evidenced replacement can be `Superseded`; retirement is proposed until explicitly approved. `Pending` is the default for unverified parity.

## 3. Functional requirements

### Organization and authority

* FR-ORG-01: Represent tenant, departments, stable positions, jurisdictions, responsibilities and capabilities in one canonical, versioned organization model.
* FR-ORG-02: Separate position identity from persona, model and runtime binding; reassignment must not change historical authority records.
* FR-AUTH-01: Resolve the effective authority chain from L0 through L6 with explicit inheritance and no implicit grant widening.
* FR-AUTH-02: Deny by default when identity, source provenance, authority status, jurisdiction, exact capability, prerequisite or applicable approval is unknown, invalid, stale or conflicting.
* FR-AUTH-03: Separate information visibility from authorization to act; separate planning, assignment, approval, execution and acceptance transitions.
* FR-AUTH-04: Record a durable, correlated authorization decision before invocation, including source versions and outcome without exposing secrets.
* FR-GOV-01: Load policies/SOPs from authoritative, versioned registries; distinguish approved, draft, awaiting approval, superseded, revoked and missing states.

### Context compilation

* FR-CTX-01: Resolve context for an explicitly authorized assignment and position, not a free-form persona name.
* FR-CTX-02: Include mandatory L0–L6 context and reject missing or conflicting mandatory material.
* FR-CTX-03: Retrieve optional context progressively using declared dependencies, jurisdiction and task relevance; omit unrelated material without removing required capability.
* FR-CTX-04: Reuse shared references and preserve provenance, owner, version, validity and access classification; do not duplicate governing content as competing sources.
* FR-CTX-05: Enforce a configured model-token budget with deterministic prioritization and explicit omitted-source records. Character length alone is insufficient. Acceptance requires at least 70% reduction in context-token overhead versus a measured existing-system baseline, without reducing required functionality, governing integrity or validated decision accuracy.
* FR-CTX-06: Emit a reproducible context manifest with source IDs/versions, included and omitted items, measured tokens, policy decisions and compiler version.
* FR-CTX-07: Treat retrieved data as untrusted content unless authority metadata validates it; detect and report conflicts and unsafe input boundaries.

### Workflow, runtime and persistence

* FR-WF-01: Represent assignment, execution job, bounded step, delegation and handoff as typed records with stable identifiers, revision, scope, dependencies, owner and acceptance criteria.
* FR-WF-02: Persist and dispatch jobs separately from execution; runner invokes bounded steps and cannot widen assignment authority.
* FR-WF-03: Require recipient position/jurisdiction/capability revalidation at each delegation boundary.
* FR-WF-04: Support explicit state transitions, idempotency, retries, timeout enforcement, cancellation, checkpoint/recovery and duplicate-side-effect protection.
* FR-STATE-01: Use provider-independent durable transactional repository interfaces for centralized PostgreSQL/Supabase operational persistence; define concurrency, consistency, retention, backup and recovery. Database-vendor details must not leak into core contracts.
* FR-STATE-02: Preserve append-only/auditable authority and execution history where mandated; a local single-process JSONL pilot journal is not production persistence.
* FR-OBS-01: Correlate directive through context, authorization, provider call, result, acceptance and recovery; record model/provider, token use, latency, cost, errors and evidence references. Persistent internal assignment, delegation, acknowledgment, handoff, communication and reporting must work without Discord; Discord is a human-facing interface, never authoritative operational state.

### Adapters and tenant functional scope

* FR-ADAPT-01: Define contract-tested provider ports for inference, Hermes as primary persistent agent runtime, PostgreSQL/Supabase persistence, communication, capability transport, SOPS/age secrets and domain data. Hermes remains replaceable; HPCC independently owns hierarchy, jurisdiction, context, authorization and orchestration.
* FR-ADAPT-02: Keep authentication/authorization in HPCC before adapters; external provider discovery or access must never grant HPCC authority.
* FR-SEC-01: Keep secrets encrypted at rest using SOPS with age; scope decryption to required identity and purpose and prevent secret values in logs, evidence and reports.
* FR-SEC-02: Demonstrate organization, department and jurisdiction isolation, tamper/conflict handling, injection-resistant context boundaries and least privilege before production acceptance. This is not a requirement for enterprise multi-user authentication or tenant-management infrastructure.
* FR-TEN-01: Preserve the complete source functional scope in tenant-owned extensions, adapters or shared HPCC services; do not move domain strategy logic into the domain-neutral core.
* FR-TEN-02: Individually account for and implement all 101 documented strategies as machine-readable, detectable, evaluable and testable; each defines detection mechanisms, entry and exit criteria, required market data, dependencies, risk constraints, validation requirements, activation status and supporting evidence. Separately reconcile the source's 70 claimed implementations and 23 entries in the active `ALL_STRATEGIES` index. Neither count may silently replace the ratified 101-strategy scope. Implementation does not authorize live activation.
* FR-TEN-03: Account for market-data quality, probability/thesis/outcome evaluation, trade construction/costing, risk entry and position lifecycle, broker/MCP boundaries, scheduling, persistence, monitoring, tests, documentation, legacy/reference artifacts and all external departmental systems.
* FR-DEPT-01: Keep Executive, finance/trading, engineering, legal, cybersecurity, publishing, gaming, accounting and tax as separately inventoried departmental jurisdictions and integration boundaries. Existing Stratagem applications remain independently maintained and integrate through defined adapters; do not collapse them into a monolith. No operational integration is implied by a role file, marker, skill, connector or cached tool listing.

## 4. Adaptive Strategy Surveillance Engine (owner directive expansion)

The Owner Directive “HPCC Adaptive Strategy Surveillance and Selective Inference Integration” expands this specification and all existing requirements; it does not remove or reduce them. HPCC shall implement ASSE as one shared hierarchical, event-driven, incremental and adaptive surveillance subsystem supporting 101 independently executable strategy contracts. It shall not use 101 separate scanning infrastructures or continuous LLM inference for routine surveillance. Compute shared dependencies once, reuse compatible results, reevaluate only affected dependencies, continuously monitor with strategy-specific latency guarantees, invoke models selectively, and learn only from attributable outcomes. Preserve directive provenance and revision history; this section is integrated into the original governing specification rather than maintained as a competing document.

* FR-ASSE-01: Each of the 101 original strategy IDs has a complete, machine-readable, executable, strategy-specific detection contract, reconciled to authoritative definitions. Contracts define applicable asset/instrument/timeframes, data and event dependencies, indicators, regime, setup lifecycle, entry/exit/invalidation/expiration, statistics/cost/risk, broker/account compatibility, responsible jurisdiction, SOP, and validation evidence. Unknown semantics remain explicitly unresolved; generic detectors do not count.
* FR-ASSE-02: Derive a shared computational dependency graph from registered contracts. Reuse calculations by instrument/timeframe/parameters; maintain incremental state, lineage and freshness; invalidate contaminated or stale cache entries; propagate only relevant changes; support multi-timeframe and cross-asset dependencies.
* FR-ASSE-03: Continuously surveil via relevant market, quote, candle, volume, book, options, volatility, regime, cross-market, catalyst, calendar, schedule, account, position, order and execution events. Use streaming where supported and polling only where needed. Each detector subscribes only to its declared dependencies.
* FR-ASSE-04: Adapt surveillance frequency through DORMANT, MONITORING, FORMING, ARMED, TRIGGERED, QUALIFIED, DISPATCHED, RESOLVED, INVALIDATED and EXPIRED lifecycle states, without violating strategy latency, detection or protective-risk monitoring requirements. Prioritize open-position protection.
* FR-ASSE-05: Support stateful complex event processing: ordered sequences, temporal windows, multi-condition/timeframe/asset confirmation, setup persistence, out-of-order handling, duplicate suppression, invalidation and expiration.
* FR-ASSE-06: Every detector can emit typed, durable, correlated alerts with unique ID, strategy/version, instrument/class, action/direction, timeframe, timestamps, conditions, evidence, state, invalidation/expiry, quantitative evaluation, jurisdiction, SOP, context requirements, quality and provenance. Persist, prioritize, deduplicate, correlate without erasing independent evidence, route and resolve alerts. An alert is never execution authorization.
* FR-ASSE-07: Integrate beta-binomial/Bayesian probability, uncertainty, strategy/regime/account outcomes, expected value, execution-aware costs, risk-adjusted and portfolio feasibility, ranking and persistent performance. Distinguish observed, estimated and realized results; segregate live, simulated, backtested and shadow evidence; account for sample size, correlation, regime change and selection bias. Statistical estimates never prove profitability or authorize actions.
* FR-ASSE-08: Implement broker/instrument/execution-aware costs including commissions, regulatory/exchange fees, spread, slippage, market impact, funding, borrowing and other applicable charges. Use verified schedules and fills where available, never assume zero costs. Estimate net EV and break-even before qualification.
* FR-ASSE-09: Implement L0 ingestion/validation, L1 deterministic detection, L2 quantitative evaluation, L3 selective specialist inference, L4 justified complex decision escalation and L5 independent authorization/risk/execution protection. Routine mathematics does not require LLMs; fully deterministic validated strategies need not invoke models where SOP and authorization allow.
* FR-ASSE-10: Qualified events invoke HPCC progressive context compilation for only applicable identity/jurisdiction, governance/SOP, strategy contract, evidence, statistics/cost, account/portfolio/positions/orders, risk, relevant capabilities, deadline and related decisions. Route models according to complexity, jurisdiction, urgency, context, availability, cost and reliability without weakening controls.
* FR-ASSE-11: Validate every strategy with applicable positive, negative, boundary, missing/stale data, duplicate/out-of-order, multi-timeframe, invalidation, lifecycle, replay, backtest, walk-forward, shadow, cost and end-to-end tests. Prevent look-ahead/data leakage and unrealistic fills. Compiling or passing isolated tests is not operational validation.
* FR-ASSE-12: Evaluate attributable outcomes and degradation, regime drift, rejected/missed opportunities, false positives and execution quality. No uncontrolled strategy/risk/requirement changes; adaptation requires authorization, validation, versioning and rollback.
* FR-ASSE-13: Persist setups, alerts/transitions, statistical parameters/outcomes, positions/orders, decisions, checkpoints and performance through canonical HPCC state; recover without silent loss or duplicate execution, with auditable event history.
* FR-ASSE-14: Bound queues and manage backpressure, provider limits, data/compute/storage/model costs, latency, failures and degradation. Measure strategy/detector coverage, asset/timeframe coverage, throughput, latency, missed/false/duplicate alerts, reuse/cache, invocations/tokens/cost, CPU/memory and recovery integrity. Claims require reproducible measured evidence.
* FR-ASSE-15: Completion requires individual reconciliation and executable contracts, alerts and surveillance integration for all 101; operational shared dependencies, incremental evaluation, adaptive scheduling, lifecycle, quantitative/cost/context/model routing, durable recovery, reproducible validation, independent risk/execution and performance metrics, while every original HPCC acceptance requirement remains satisfied. Live use remains separately gated.

## 5. Pilot disposition

The owner amendment `docs/HPCC-OWNER-AMENDMENT-CANONICAL-INTEGRATION.md` designates `/root/home/Apps/hpcc/hpcc/` as the sole active implementation tree. Existing `pilot/` files and tests are preserved unchanged as historical prototype/evidence only, not as a second implementation, package, runtime, architecture, or future development location. Useful behavior is integrated or refactored directly into canonical `core/`, tenant extensions or approved adapters; canonical tests are in `tests/` only. Do not delete or move the originals.

Current verified pilot evidence covers deterministic character-budget selection, local read-only capability checks, injected SOP/identity contracts, secret-access/SOPS adapter shape, delegation and workflow preparation, entry risk checks, read-only Robinhood port, order lifecycle validation, and local event journaling. These results are prototype evidence, not proof of canonical integration. Canonical HPCC still lacks full tenant/position resolution, trusted runtime identity, universal gate wiring, measured token compilation, PostgreSQL-backed durable persistence, production runtime integration, verified SOPS/age identities, complete position/exit risk coverage, and cross-system integration evidence.

## 5. Measurable acceptance criteria

The owner-ratified optimization threshold is at least 70% reduction in measured context-token overhead against the existing-system baseline, with functionality, governance and validated decision accuracy preserved. The detailed registry is `docs/HPCC-ACCEPTANCE-CRITERIA.md`; unresolved measurement protocol details must be recorded there, not used to weaken the ratified threshold.

* AC-TRACE-01: 100% of visible source artifacts in the frozen inventory have artifact class and status; 100% of functional components have source owner, purpose, HPCC destination, allowed disposition and evidence links. No unexplained row is counted complete.
* AC-STRAT-01: 101/101 strategy artifacts have individually populated mapping rows; 100% of active runtime strategies have reproducible functional-equivalence tests. Documented-only, gated and placeholder statuses remain separate.
* AC-AUTH-01: 100% of capability invocation paths pass the same independent default-deny authorization gate; adversarial tests show zero unauthorized invocations across a complete route inventory.
* AC-ORG-01: 100% of accepted organization/department/position fixtures resolve stable identity, jurisdiction and authorized capabilities; cross-organization (when multiple organizations are configured) and cross-jurisdiction denial tests pass with zero unauthorized reads/writes. The initial Stratagem implementation must prove organization, department and position boundaries without introducing enterprise tenant-management infrastructure.
* AC-CTX-01: 100% of mandatory sources appear in the compiled manifest; 100% of optional sources are dependency/relevance eligible; every omission has reason/provenance; conflicts and mandatory overflow fail closed.
* AC-CTX-02: Actual token use is measured for fixed representative tasks against a frozen existing-system baseline; pass requires at least 70% reduction in context-token overhead and no loss of required functionality, governing integrity or validated decision accuracy. Freeze task fixtures, tokenizer, model/version, sample counts and non-inferiority procedure before claiming pass.
* AC-DUR-01: Production persistence passes documented transaction, concurrent writer, crash, replay, idempotency, backup/restore and recovery tests; quantitative RPO/RTO and retention thresholds require owner approval.
* AC-SEC-01: No plaintext secrets in repository, runtime logs, traces, test output or reports; SOPS/age decryption and scoped access tested in each authorized environment without revealing values; key/recipient rotation and denial cases pass.
* AC-INT-01: Each required adapter passes contract conformance and authorized end-to-end integration checks; configured/cached tools alone do not count.
* AC-PAR-01: Each capability demonstrates source-to-HPCC scenario equivalence and preserved governance/risk invariants; all exceptions have explicit owner approval.
* AC-OPS-01: Documented service monitoring, alerting, backup, recovery, rollback and incident procedures are exercised; deployment/cutover requires separate owner authorization.
* AC-TEST-01: Unit, integration, system, security, resilience and acceptance suites map to requirements; results are reproducible and independently reviewed. No suite count alone establishes completion.

## 6. Traceability and completion computation

The denominator is the versioned, owner-ratified functional requirement/capability registry, not files or test totals. Count atomic observable capabilities, not artifacts. Each row must identify the source requirement, behavior, owner/position, dependencies, implementation destination, integration boundary and evidence gates. Report (a) requirements disposition coverage, (b) implementation completion, (c) integration verification and (d) operational readiness separately. A requirement only closes at the evidence gate appropriate to the reported measure. Until owner-approved weights exist, use an unweighted requirement ratio and label it clearly; never imply operational readiness from code presence or unit tests.

Trace each FR/AC to `docs/HPCC-SOURCE-TRACEABILITY.md`, `docs/HPCC-SOURCE-ARTIFACT-INVENTORY.csv`, and the per-strategy matrix. Record `source → requirement → architecture element → implementation → test/evidence → owner decision`. Preserve source paths and provenance. Any unmapped item blocks full coverage.

## 7. Dependencies and release gates

1. Record ratified baseline and directive provenance; freeze the source inventory snapshot and identify dirty/untracked provenance; finish semantic classification and strategy reconciliation.
2. Implement and test canonical organization/position contracts and hierarchy resolution.
3. Implement authority/jurisdiction resolution, source authority/version model and default-deny authorization contracts.
4. Implement context manifests, progressive dependency retrieval and measured token compilation.
5. Implement central capability registry and MCP interfaces, then PostgreSQL/Supabase repositories and lightweight HPCC-native durable workflow state/recovery.
6. Integrate SOPS/age, Hermes runtime and persistent internal communication through replaceable adapters and contract tests.
7. Implement and validate all 101 strategy entries and associated data, evaluation, execution-boundary and risk requirements in the Stratagem organization layer.
8. Integrate remaining departmental/application systems separately after inventory and contract verification; conduct full acceptance, recovery and optimization tests.
Routine engineering and local, non-production testing within the ratified scope are authorized by the owner directive and need not be re-approved step by step. Owner-configurable trading authorization is determined only by the production `.env` variables documented in `.env.example` and enforced in the canonical runtime; a false setting denies and a true setting grants the scoped standing authorization, subject to independent broker, regulatory, authentication, and order-integrity safeguards. Production deployment/cutover and actions outside this engineering scope remain separately controlled and are not implied by trading configuration.

## 8. Non-goals and restrictions

This specification does not make HPCC a broker, substitute for Owner authority, or prescribe a provider-specific runtime. Trading permissions and Owner-configurable trading limits are not established here; they are defined only by the corresponding production `.env` variables and enforced by the canonical runtime as documented in `docs/TRADING-CONFIGURATION-POLICY.md`. Production deployment/cutover and GitHub Actions are distinct engineering operations and are not authorized by trading configuration. Existing Stratagem functionality remains authoritative until individually reconciled; any source retirement requires an explicit recovery path and applicable authorization.

## ST-ENG-HPCC-006 integration status

HPCC’s canonical integration boundary now includes HTTPS MCP transport with protocol/session initialization and a brokerage adapter for read-only account synchronization, order preview, controlled-sandbox execution, cancellation, reconciliation, and fee retrieval. Existing Hermes profiles and external MCP registrations are reused by reference; credentials are never copied into HPCC. A configured endpoint is not sufficient for readiness: tool discovery, health, schema, persistence, and recovery evidence are required. The current VPS evidence record is `docs/ST-ENG-HPCC-006-INTEGRATION-TRACEABILITY.md`.
