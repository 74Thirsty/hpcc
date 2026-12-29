# HPCC Canonical Architecture Baseline

Status: Owner-ratified architectural baseline, based on the Owner Directive “HPCC ARCHITECTURAL RATIFICATION & IMPLEMENTATION AUTHORIZATION” supplied 2026-12-26. The owner authorized routine engineering implementation and local, non-production testing in dependency order. This does not authorize live trading, production deployment, production cutover, GitHub Actions, or interruption of existing services.

## 1. Purpose and scope

HPCC (Hierarchical Progressive Context Compilation) is a domain-neutral organizational operating architecture. It resolves and compiles the minimum sufficient, authorized context required for an objective, then coordinates execution through replaceable runtime and service adapters. Stratagem Trader supplies the initial reference tenant and defines functional coverage; it does not define the HPCC core or authorize trading through HPCC.

The architecture accounts for all Stratagem functional domains, including strategy discovery/evaluation, market data, governance, risk, execution boundaries, persistent state, evidence, scheduling, agents, integrations, security, monitoring, tests, and historical/supporting artifacts. No source capability is excluded by this architecture. A source-to-destination disposition is tracked in `docs/HPCC-SOURCE-TRACEABILITY.md`, the path ledger in `docs/HPCC-SOURCE-ARTIFACT-INVENTORY.csv`, strategy rows in `docs/HPCC-STRATEGY-PARITY.csv`, and active requirements with provenance in `docs/HPCC-REQUIREMENTS-REGISTRY.csv`. Tech-site findings are permitted design references only for owner-authorized agent-management and efficiency topics; they are not Stratagem functional requirements or acceptance evidence. Its website/UI, publishing, and business-specific application functionality is excluded.

## 2. Recovered principles and authority status

The owner ratified HPCC as the unified synthesis of SHCA and PCC. They are constituent principles, not competing implementations. The ratified foundation includes position-based organization; hierarchical inheritance; progressive retrieval; minimum-sufficient context; shared authoritative references; explicit authority boundaries; persistent continuity; observable lifecycle; and verifiable results. Historical source documents retain their original status labels; this owner directive is the superseding ratification record for HPCC and does not rewrite those documents. Remaining implementation details and externally gated actions are tracked in `docs/HPCC-OWNER-DECISIONS.md`.

Owner authority is the root. Access to information is not authorization to act. Planning, assignment, execution, and verification are separate lifecycle transitions. For trading, Owner-configurable permissions and limits come solely from `.env` as specified in `docs/TRADING-CONFIGURATION-POLICY.md`; no policy, agent, workflow, or code default may independently add or override such settings. The independent identity, jurisdiction, authentication, broker, regulatory, order-integrity and operational safeguards remain enforceable.

## 3. Logical architecture

### 3.1 Seven context/authority layers

* L0 Sovereign: owner authority, immutable boundaries, approval and escalation.
* L1 Organizational: tenant objectives, governing policies, source authority and versions.
* L2 Departmental: department remit, jurisdiction, shared knowledge and controls.
* L3 Positional: stable position identity, responsibilities and capability grants; persona/model is a mutable binding, not the filesystem or authority identity.
* L4 Assignment: directive, scope, owner, revision, required evidence, approval state and acceptance criteria.
* L5 Operational: only relevant domain knowledge, procedures, data and integration references.
* L6 Working: bounded, temporary task inputs, outputs and execution context.

Inheritance is explicit and constrained by jurisdiction. Child context may add narrower information but cannot silently override higher authority or widen a grant. Conflicts, stale sources, missing provenance, unresolved authority, or mandatory-context overflow fail closed.

### 3.2 Core components and boundaries

1. **Organization/position registry** — canonical organization-owned hierarchy, permanent position IDs, defined jurisdiction, parent authority, persistent operational identity and capability profile. Persona, presentation name and model are interchangeable bindings, not authority identity or filesystem path. Derived indexes are not competing authorities.
2. **Source authority registry** — source owner, authority level, version, validity, provenance, status and conflict links. Registry status and derived discovery views are distinct.
3. **Context compiler** — resolve assignment and position; collect mandatory context by L0–L6; retrieve optional dependencies progressively; deduplicate shared references; validate source status, scope and conflicts; apply model-token budget; emit a provenance-bearing context manifest and measurements.
4. **Governance/authorization gate** — deterministic default-deny authorization before any capability call, with independently validated identity, position, tenant, jurisdiction, exact capability, SOP/policy approval, prerequisites and durable decision record. Model instructions alone are not enforcement.
5. **Assignment and execution lifecycle** — durable, provider-neutral state transitions for directive, assignment, approval, invocation, result, acceptance, failure and recovery. Persisted jobs/steps are separate from bounded runner invocations; delegation cannot expand authority.
6. **Persistence/evidence** — provider-independent repository interfaces implemented by PostgreSQL/Supabase for centralized operational persistence; transactional state, idempotency, correlation IDs, replay/checkpoint/recovery semantics, retention and auditability. Local JSONL is preserved as pilot evidence, not the production persistence contract. Workflow orchestration is HPCC-native and lightweight; Temporal is not an HPCC dependency.
7. **Adapter ports** — inference/model routing, agent runtime (Hermes), capability transport (MCP), communication (Discord or alternatives), persistence (PostgreSQL/Supabase or alternatives), secrets (SOPS/age), domain data and external applications. HPCC owns contracts and authorization; providers do not become authority sources.
8. **Organization extensions** — tenant-owned strategies, risk policies, SOPs, department knowledge, applications and integration bindings. Trading algorithms and Stratagem policy remain outside domain-neutral core.
9. **Observability/benchmarking** — lifecycle, authority decisions, context sources, token count, provider/model, latency, cost, result/acceptance, errors and recovery, with privacy-safe evidence and reproducible benchmark fixtures.

### 3.3 Request lifecycle

Owner/authority issues a versioned directive → organization resolves the authorized position and jurisdiction → assignment is validated → context compiler gathers and validates minimum sufficient context → governance gate authorizes the exact capability → execution adapter runs a bounded step → durable state/evidence records result → acceptance and recovery decisions are evaluated. No step implies the next. A proposal, available tool, or successful test is not approval.

### 3.4 Stratagem boundary and scope preservation

Stratagem is a tenant/reference organization. Its source implementations define capabilities to account for, not code to copy indiscriminately. Strategies, market-data adapters, trade construction, risk policy, SOPs, broker lifecycle, and operational positions belong to Stratagem-owned extensions/adapters. HPCC core supplies organization, context, authority, workflow, persistence, adapter, and evidence contracts. Risk enforcement must remain deterministic and independent of LLM inference; any trading or brokerage execution remains subject to Stratagem authority, approved SOPs, independent risk controls, and separate deployment authorization.

Department systems are separate integration boundaries, not assumed to be implemented in HPCC: executive/owner authority; finance/trading; engineering; legal; cybersecurity; publishing; gaming; accounting and tax. Each requires a tenant-owned inventory, responsible position, data classification, contract, authorization, and independent operational verification before integration.

## 4. Adaptive Strategy Surveillance Engine (ASSE)

Owner Directive “HPCC Adaptive Strategy Surveillance and Selective Inference Integration” expands the ratified HPCC baseline. It is incorporated here and in `SPECIFICATION.md`; it does not supersede or reduce prior requirements. ASSE is one unified hierarchical event-driven surveillance subsystem with 101 independently executable, strategy-specific detector contracts—not 101 scanning services and not an LLM loop. It computes shared compatible dependencies once, maintains incremental state and provenance, reevaluates affected dependants only, and adapts evaluation cadence without violating strategy latency or protective risk-monitoring requirements.

Canonical data flow: normalized and quality-checked events → contract-derived shared dependency graph and incremental features → stateful strategy detectors/complex-event processing → durable correlated signal lifecycle → deterministic quantitative qualification (Bayesian/beta-binomial uncertainty, regime, costs, expected value, risk and feasibility) → selective authorized model routing and Progressive Context Compilation only when needed → independent authorization and deterministic risk/execution controls → durable outcomes and performance feedback. Streaming is preferred where supported; scheduled polling is bounded and justified. Setup lifecycle includes dormant, monitoring, forming, armed, triggered, qualified, dispatched, resolved, invalidated and expired. Ordering, temporal windows, deduplication, correlation, expiry, backpressure and recovery are first-class. Signal evidence is retained independently when correlated; signals never authorize trades.

Every one of the 101 source strategy definitions must be reconciled into a machine-readable strategy-specific contract and detector, including data/assets/timeframes/events/regimes, setup/entry/exit/invalidation/expiry, cost/risk, account/broker compatibility, position jurisdiction, SOP and validation requirements. Missing source semantics remain unresolved rather than being replaced by generic logic. Acceptance includes replay, walk-forward and shadow evaluation where applicable; leakage/look-ahead prevention; durable recovery; and reproducible measurements of coverage, throughput, detection/alert latency, missed/false/duplicate signals, dependency reuse, cache effectiveness, model calls/tokens/cost, CPU/memory and recovery. No efficiency claim without benchmarks. See FR-ASSE-01–15 and the ASSE-specific acceptance rows in `docs/HPCC-ACCEPTANCE-CRITERIA.md`.

## 5. Integration disposition

* Hermes: primary persistent agent runtime behind a replaceable adapter; HPCC owns assignment, authority, context and orchestration contracts.
* MCP: capability transport/discovery adapter; HPCC independently authorizes every call (default deny).
* Model providers: external inference adapters behind HPCC-owned routing/telemetry policy.
* PostgreSQL/Supabase: external persistence implementation behind provider-neutral transactional contracts; no provider is assumed active.
* Discord: external communication surface only; it cannot grant authority.
* SOPS/age: required encrypted secrets-management contract. Use proportionate single-owner controls, least-privilege agent permissions and credential isolation; do not add unnecessary multi-user or enterprise-tenant authentication. Environment/key/recipient parity must be proven without exposing secret values.
* Stratagem and its brokerage/data providers: tenant and external domain integrations, not HPCC-core dependencies.

## 5. Prototype preservation and canonical integration

The owner amendment `docs/HPCC-OWNER-AMENDMENT-CANONICAL-INTEGRATION.md` makes `hpcc/` the sole active implementation tree. Preserve existing `pilot/` files unchanged as an immutable provenance/evidence snapshot only: no further pilot development, package/runtime use, separate architecture, or duplicate implementation. Port/refactor useful verified behavior directly into canonical `core/` or approved adapters. Canonical tests live only in `tests/`. Do not delete or move prototype files.

### Component dispositions (baseline decision)

| Pilot component | Disposition | Rationale / boundary |
|---|---|---|
| `pilot/src/context-compiler.ts` | ADAPT | Preserve the tested mandatory-before-optional and fail-closed budget behavior. Rework character budgeting, caller-provided hierarchy, and missing source provenance under canonical registry/tokenizer contracts. |
| `pilot/src/governance.ts`, `delegation.ts` | ADAPT | Preserve deterministic deny behavior as test evidence; replace caller-supplied grants with canonical position/authority resolution and centralized invocation gate. |
| `pilot/src/workflow.ts` | ADAPT | Preserve bounded step-preparation behavior; integrate durable assignment/state and trusted identity before any executor. It is not a production executor. |
| `pilot/src/execution-store.ts` | RETAIN AS PILOT EVIDENCE; REBUILD PRODUCTION PERSISTENCE | Preserve local append-only journal and tests. Its process-local queue/JSONL durability boundary is insufficient for canonical multi-process persistence. Do not delete or migrate it now. |
| `pilot/src/sop-gate.ts` | ADAPT | Preserve contract tests and exact-scope fail-closed shape; implement trusted registry, identity, approval and durable audit adapters. Do not import Stratagem identities or confer its permissions. |
| `pilot/src/secret-access.ts` | ADAPT; NOT DEPLOYABLE | Preserve fake-port contract tests. Production SOPS/age identity, recipient, secret delivery, and filesystem race controls remain unverified; no real secrets accessed. |
| `pilot/src/risk-gate.ts` | ADAPT AS STRATAGEM TENANT EXTENSION | Preserve the entry-only test evidence and tenant mapping; do not place N1–N4 values/policy in universal core. Position/exit risk lifecycle remains incomplete. |
| `pilot/src/order-lifecycle.ts` | ADAPT AS DOMAIN CONTRACT | Preserve tested event/state semantics as source-functional evidence; no broker client or live invocation is included. |
| `pilot/src/robinhood-adapter.ts` | KEEP ISOLATED AS READ-ONLY TENANT ADAPTER PROTOTYPE | Retain read-only fake-port tests and account/freshness validation. No live integration or account access is established or authorized here. |
| `pilot/src/capability-catalog.ts` | REBUILD | Two-item pilot allowlist is not the canonical registry. Keep old file/tests as pilot evidence; create central catalog governed by position/jurisdiction and default-deny checks. |
| Pilot tests and README | RETAIN AS PILOT EVIDENCE | Keep exact historical results; migrate/rewrite tests only when a canonical contract exists. Never count pilot results as integration or production acceptance. |

No pilot component is currently classified as production-reusable without adaptation. Existing `pilot/` files and evidence remain preserved. These dispositions authorize the described engineering sequence only; they do not authorize live trading, production deployment, source retirement, or real-secret access.

## 6. Optimization and measurable claims

Optimization must preserve capability scope. The owner requires at least 70% reduction in context-token overhead against a measured existing-system baseline, using actual model token counts, while preserving functionality, governing integrity and validated decision accuracy. Use shared versioned governing references, position/jurisdiction-scoped context, dependency-aware retrieval and progressive optional loading. Fix the benchmark task set, tokenizer/model, baseline capture and quality non-inferiority checks in the acceptance registry before claiming the threshold is met. Character counts are not token measurements.

## 7. Migration and acceptance governance

Every source artifact is recorded in `docs/HPCC-SOURCE-ARTIFACT-INVENTORY.csv` with an artifact class; every capability needs an explicit disposition, intended destination, current implementation evidence, integration evidence, functional-equivalence evidence and optimization evidence. `Pending` is the conservative status until demonstrated. `Proposed retirement` requires separate owner approval. The 101 documented strategy entries and 23 entries in the inspected active `ALL_STRATEGIES` index are tracked separately; neither count may be substituted for the other. The strategy matrix identifies their relationship and missing per-strategy equivalence evidence.

Acceptance criteria are in `docs/HPCC-ACCEPTANCE-CRITERIA.md`; owner decisions are in `docs/HPCC-OWNER-DECISIONS.md`; sequencing/dependencies are in `docs/HPCC-IMPLEMENTATION-PLAN.md`. Architecture/specification approval, implementation authorization, integration authorization and deployment authorization are distinct gates.

## 8. Current status and change control

This baseline records owner-ratified architecture, not proof of implementation or operational readiness. The source and destination worktrees contain pre-existing changes; do not infer provenance from Git cleanliness. No source functionality is retired, no production system is changed, and no deployment/cutover is authorized. Every capability must have one evidence-backed disposition: Reimplemented, Reused, Consolidated, Superseded, or explicitly owner-approved retirement. Amend this document through traceable changes that preserve prior decisions and link acceptance evidence.

### ST-ENG-HPCC-006 integration amendment

Existing Hermes, MCP, brokerage, market-data, model, PostgreSQL/Supabase, Discord, and Paperclip resources remain external composition boundaries. HPCC adds `adapters/integrations/mcp-http.ts` for authenticated HTTPS JSON-RPC/SSE MCP transport (including MCP session initialization and Hermes token-store compatibility) and `adapters/integrations/brokerage.ts` for canonical brokerage account, portfolio, order-preview, execution, cancellation, reconciliation, and fee contracts. Credentials remain in the owning integration store. Runtime readiness is not inferred from configured URLs: each adapter requires health and schema evidence, and state-changing operations remain controlled-sandbox only until owner-approved production integration evidence exists. Detailed inventory and verification are recorded in `docs/ST-ENG-HPCC-006-INTEGRATION-TRACEABILITY.md`.
