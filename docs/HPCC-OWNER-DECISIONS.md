# HPCC Owner Decision Register

Status: Reconciled against the Owner Directive “HPCC ARCHITECTURAL RATIFICATION & IMPLEMENTATION AUTHORIZATION” supplied 2026-12-26. That directive ratifies the decisions explicitly stated below and authorizes routine engineering implementation and local, non-production testing in dependency order. This register does not authorize live trading, production deployment/cutover, GitHub Actions, or interruption of existing services.

## Current resolution and remaining decision ledger

| ID | Owner resolution / current status | Remaining question and recommendation | Exactly blocked work |
|---|---|---|---|
| D-01 | RESOLVED: HPCC is the unified synthesis of SHCA and PCC. They are constituent principles, not separate implementations. | No baseline ratification question remains. Keep original historical status labels unchanged; use the owner directive as HPCC ratification provenance. | None for routine engineering. Any amendment to ratified principles requires owner decision. |
| D-02 | SCOPE RESOLVED: all 101 documented strategies are required and must be machine-readable, detectable, evaluable and testable. The source's 70 claimed implementations and 23 active-index entries remain distinct evidence states, not substitutes for the 101 requirement. | Complete a row-by-row audit of the 101 docs, 70 claims, 23 index entries, engine paths, gates, tests and risk/entry/exit links. Recommend preserving all 101 IDs, marking factual source states separately, then implement missing HPCC behavior. | No strategy implementation/parity claim until source status and per-strategy behavior are reconciled; shared generic contracts and registry validation can proceed. Live activation remains separately prohibited. |
| D-03 | RESOLVED: each position has permanent ID, jurisdiction, parent authority, persistent operational identity and capability profile; persona/name/model are interchangeable bindings; filesystem is position-based. | No architecture choice remains. Exact tenant/department/position assignments still require source evidence and may be escalated only where source authority conflicts. | None for generic contracts/resolver. Department-specific activation is gated by inventory and authorization evidence. |
| D-04 | PRINCIPLE RESOLVED: hierarchical inheritance, progressive/minimum-sufficient context and dynamic retrieval are required. | Technical detail remains: mandatory source catalog, source precedence/status/freshness and conflict/override protocol. Recommend a versioned authority registry and fail-closed unresolved mandatory conflicts; do not infer authority from file order. | Full compiler-to-authority integration and acceptance of source conflicts; deterministic compiler contracts and local tests may proceed. |
| D-05 | AMENDED BY `HPCC-OWNER-AMENDMENT-CANONICAL-INTEGRATION.md`: preserve original pilot files unchanged as a historical traceability snapshot; `hpcc/` is the sole active implementation tree. Integrate useful behavior directly into canonical modules after mapping it to approved requirements. | No separate pilot architecture, active development tree, package/runtime, duplicate registry or competing implementation. Component-level dispositions and canonical destinations are recorded in `ARCHITECTURE.md`; no prototype artifact is deleted or moved. | None for canonical integration within the approved sequence; do not add or modify pilot files. Production reuse and operational activation remain independently gated. |
| D-06 | RESOLVED: Hermes is the primary persistent runtime behind replaceable runtime adapters; HPCC independently owns hierarchy, jurisdiction, context, authorization and orchestration. | Exact profile-to-position mapping and authenticated runtime contract require verification. Recommend stable position IDs as HPCC authority keys; runtime/profile IDs are adapter bindings. | Live Hermes/profile integration and authenticated agent invocation; interface and mock contract tests may proceed. |
| D-07 | RESOLVED: PostgreSQL/Supabase supplies centralized operational persistence through provider-independent repository interfaces. HPCC-native lightweight workflows use this persistence; Temporal is not a dependency. | Quantitative retention, backup, RPO/RTO and transaction/isolation parameters remain engineering acceptance details; propose fail-closed transactions, documented recovery tests, and thresholds before operational acceptance. | Database-backed workflow, durable recovery and production readiness until a safe test environment and operational targets are set; provider-independent repository interfaces can proceed. |
| D-08 | POLICY RESOLVED: SOPS/age required; single-owner and proportionate security; least-privilege agent permissions and credential isolation; no unnecessary enterprise/multi-user auth. | Exact recipients, authorized decryption identities, local/cloud delivery and rotation procedures remain operational security choices. Recommend separately scoped age identities and secret-free verification; no key/credential changes are authorized by this document. | Real secret-dependent integrations and deployment validation. SOPS interface and tests with fakes can proceed without reading or changing secrets. |
| D-09 | THRESHOLD RESOLVED: at least 70% reduction in context-token overhead versus measured existing-system baseline, without loss of functionality, governing integrity or validated decision accuracy. | Benchmark task set, tokenizer/model version, baseline capture, sample and non-inferiority protocol remain. Recommend frozen representative task fixtures and identical provider/model/output/governance conditions. | Claiming optimization acceptance or completion; instrumentation and benchmark fixture construction can proceed. |
| D-10 | SCOPE RESOLVED: preserve the complete source functional scope; keep existing Stratagem applications independently maintained behind defined adapters; no unnecessary monolith. | External department inventories, named owners, data classifications and contracts are still needed. Recommend separate domain registers and adapter contracts; do not infer deployment from profiles/markers. | Department-specific integration and overall operational parity for unverified domains; generic adapter contracts can proceed. |
| D-11 | RESOLVED: one centralized registry for MCP servers, tools, skills and available actions; discovery/access are position-, jurisdiction- and assignment-relevant. | Technical validation/freshness and dispatch-entry-point inventory remain. Recommend HPCC canonical catalog/policy, MCP discovery/transport only, and one central HPCC default-deny gate before every invocation. | Live MCP invocation and claims of universal gate coverage until route inventory and tests pass; catalog schema/local validators can proceed. |
| D-12 | RESOLVED: strategy implementation does not authorize live trading activation. Live trading, deployment and production cutover require separate authorization; existing risk/governance boundaries remain. | No additional execution authority is inferred. Recommend keeping consequential capabilities unavailable in all local tests unless they use isolated fakes and cannot reach a broker. | Live broker calls, live trade activation, production broker integration, deployment and cutover. Local fake-port tests and read-only contract work can proceed. |
| D-15 | PRINCIPLE RESOLVED: completion is measured against approved functional requirements and evidence, never raw file/test counts. | Exact initial atomic requirement registry, weights and exception weighting remain. Recommend equal-weight binary requirement rows for an auditable initial ratio; report disposition, implementation, integration and operational readiness separately. Do not invent criticality weights. | A final overall percent until the atomic registry is frozen; requirement decomposition and separate interim evidence counts can proceed. |
| D-16 | PATHS RESOLVED: source `/root/home/Apps/stratagem-trader`, Git root `/root/home/Apps/hpcc`, application `/root/home/Apps/hpcc/hpcc`. Preserve nested layout; do not flatten. | Exact frozen source snapshot across dirty/untracked paths still requires a timestamped manifest and provenance classification. Recommend preserve current working tree as observed and do not auto-sync/pull/merge; owner disposition any excluded paths. | Reproducible final parity and migration/cutover from an unfrozen source snapshot; read-only inventory and documentation can proceed. |

### Owner decisions still requested

No additional owner decision is recorded beyond the decisions listed in this register. Unsupported material from earlier drafts has been withdrawn and does not define HPCC scope. D-04, D-07, D-08, D-09, D-10, D-11, D-15 and D-16 have ratified architectural direction; unresolved numeric acceptance details and source-provenance work are engineering tasks, not new owner blockers. Escalate only a genuinely material change to owner authority, safety, data preservation, or the ratified scope.

### Functional denominator proposal

Use versioned atomic functional requirements, not artifact count. Each requirement row must have a unique ID, authoritative source, observable behavior/input/output, governing and risk invariant, responsible position/domain, dependencies, target interface, integration boundary, test/evidence gate, and status. The source artifact census (5,332 visible Git paths) is an audit index only. Strategy rows remain a required sub-ledger of 101. Report separate ratios for (1) artifact classification, (2) functional disposition coverage, (3) implementation completion, (4) integration verification and (5) operational acceptance. For initial implementation, use unweighted binary requirement rows and disclose the frozen denominator/version; introduce weighting only with owner approval.

### Work authorized after ratification

The owner directive already ratifies the baseline and authorizes routine engineering/local non-production tests, so implementation does not need a second blanket approval. Sequence: (1) freeze and validate functional requirement rows and evidence links; (2) canonical organization/position schemas and resolver; (3) source-authority/jurisdiction and default-deny governance; (4) progressive context/retrieval and measured token instrumentation; (5) central capability catalog/MCP transport contracts; (6) PostgreSQL repositories and HPCC-native workflow persistence/recovery; (7) SOPS/age adapter without accessing or changing real secrets; (8) Hermes adapter contracts; (9) persistent internal task/delegation/communication; (10) strategy source reconciliation, detection/evaluation/test implementation across all 101 IDs; (11) department/application adapters; (12) full security, recovery, parity and 70% optimization acceptance. No live trading, production deployment/cutover, GitHub Actions or service interruption is included.

## D-01 — Ratify the HPCC/PCC and SHCA authority baseline

Question: What is the approved authority and precedence of HPCC/PCC principles, SHCA, owner directives, tenant governance and this baseline? Is SHCA ratified, amended, rejected, or superseded?

Options:
A. Ratify the recovered HPCC/PCC principles and SHCA as a versioned baseline, with explicit owner/date, precedence and amendment process.
B. Ratify HPCC/PCC but keep SHCA tenant-specific or pending.
C. Reject or replace one or both proposals with a new owner-issued baseline while preserving the prior records.

Recommendation: A, if the owner confirms the recovered concepts. It preserves the established foundations and resolves status ambiguity without rewriting history. SHCA must remain non-authoritative until the owner explicitly ratifies it.

Consequences: A gives implementers a stable authority hierarchy but makes approved amendments necessary for later changes. B maintains separation but requires an explicit mapping of SHCA principles into tenant rules. C provides a clean authority record but requires a documented supersession and full requirements reconciliation.

Blocked dependencies: Final architecture/specification approval; authority registry; governance enforcement; acceptance baseline.

## D-02 — Resolve the strategy universe and its status model

Question: What is the canonical strategy universe and what does “implemented” mean? Evidence currently shows 101 strategy documents; those documents claim 70 `IMPLEMENTED` or gated implementation statuses; `agent/scripts/strategy/index.mjs` builds `ALL_STRATEGIES` from four arrays totaling 23 entries. The 23 indexed IDs match entries among the 101 documents. `remaining_strategies.mjs` and `missing_101_strategies.mjs` are named as source paths in documents, but a path/name is not proof of full strategy behavior or activation.

Options:
A. Treat the 101 documents as the canonical inventory, with per-strategy states for documented, code-present, active-indexed, data-gated, tested, risk-covered and HPCC-equivalent.
B. Treat only the 23 active-index entries as current active scope and the other 78 as documented backlog/reference, pending owner disposition.
C. Adopt a different owner-defined strategy universe after an audited registry reconciliation.

Recommendation: A for inventory and traceability, with the current active runtime set reported separately as 23. This accounts for every documented strategy without falsely equating 70 claims with active or verified behavior. Do not assume 70−23 means exactly 47 missing implementations: status classes may differ and require row-level evidence.

Consequences: A maximizes traceability and requires a per-row audit before parity claims. B narrows the active execution scope but risks dropping required functionality unless owner approves each disposition. C may resolve historical drift but requires authoritative provenance and explicit dispositions for all existing entries.

Blocked dependencies: Strategy denominator, evaluator integration, per-strategy tests, strategy migration and any claim of strategy parity.

## D-03 — Approve the canonical organization and position model

Question: Which entities and stable identifiers define organization, department, position, jurisdiction, responsibility, capability and persona/runtime binding? Which department owns strategy, risk, execution, portfolio oversight and shared data functions?

Options:
A. Stable tenant/department/position IDs define authority; persona/model/runtime bindings are mutable attributes separate from position identity.
B. Use agent/persona identity as the primary organizational identity.
C. Defer organization resolution and pass caller-supplied positions/grants as the pilot does.

Recommendation: A. It matches the position-based principle, supports reassignment without changing historical authority, and allows scoped context and tenant isolation. B entangles identity/presentation with permissions. C cannot establish trusted authority or production jurisdiction.

Consequences: A requires authoritative registry/schema ownership and migration mapping. B is simpler initially but creates authority drift and duplicate identity risk. C keeps a small prototype but blocks real organizational execution.

Blocked dependencies: Tenant model, hierarchy resolver, context inheritance, identity, authorization, agent/department mapping and integration tests.

## D-04 — Define mandatory context sources and conflict precedence

Question: For each L0–L6 layer, which sources are mandatory, how are authority, version, freshness and jurisdiction resolved, and how are conflicts, revocation and emergency overrides handled?

Options:
A. Require a versioned source authority registry; explicit mandatory/optional status, owner, jurisdiction, validity and conflict rules; fail closed on unresolved mandatory conflicts.
B. Treat directory order or the latest file as precedence.
C. Let each caller provide an arbitrary list and decide precedence at runtime.

Recommendation: A. It makes context resolution auditable and prevents arbitrary caller ordering from becoming authority. B is deterministic but not semantically safe. C resembles the pilot input contract and cannot establish provenance or a shared policy.

Consequences: A adds registry and lifecycle work, but enables safe progressive compilation. B is easy to implement and fragile under file moves/duplicates. C is flexible for tests but unsuitable as the authoritative production contract.

Blocked dependencies: Context compiler acceptance, progressive retrieval, conflict handling, source provenance and tenant context.

## D-05 — Decide pilot disposition and canonical location

Question: How should the existing `hpcc/pilot/` code be treated relative to the scaffold under `hpcc/core/`, `adapters/`, `organizations/`, `runtime/` and other directories?

Options:
A. Preserve pilot in place; review each file and assign retain/adapt/rebuild/consolidate disposition after baseline approval.
B. Promote the pilot wholesale into canonical implementation.
C. Freeze it as historical evidence and rebuild all functionality.

Recommendation: A. It preserves evidence while avoiding treating prototype contracts as approved architecture. B imports unresolved assumptions. C risks unnecessary duplication and loss of tested knowledge.

Consequences: A requires a component-level disposition review before code movement. B may be faster but creates technical and authority debt. C offers clean architecture but costs more and requires proof that no behavior is lost.

Blocked dependencies: Further pilot feature work, canonical code placement, API stabilization and test migration.

## D-06 — Select the runtime/agent integration contract

Question: Which runtime is supported first, what lifecycle operations HPCC owns, and what profile/position mappings are authoritative?

Options:
A. Define a provider-neutral runtime port and contract suite; integrate Hermes as one replaceable adapter after profile mapping and identity are verified.
B. Make Hermes-specific interfaces the core runtime API.
C. Keep runtime integration out of scope and operate only as a library.

Recommendation: A. It preserves the recorded plan to externalize Hermes while keeping HPCC in control of assignments, authorization and telemetry. B couples core authority to a provider. C avoids integration risk but does not meet organizational operational goals.

Consequences: A requires adapter contract, authenticated profile-to-position mapping and conformance tests. B may reduce initial adapter work but increases lock-in and confuses provider identity with HPCC authority. C leaves delegation and actual execution unverified.

Blocked dependencies: Agent invocation, delegation, orchestration, persistent memory integration and inter-agent communication.

## D-07 — Select durable persistence guarantees and provider boundary

Question: What state is durable, what consistency and concurrency guarantees apply, what evidence retention is required, and which provider implements them?

Options:
A. Approve provider-neutral transactional contracts first; select PostgreSQL/Supabase or another provider through a separately reviewed adapter decision.
B. Standardize directly on PostgreSQL/Supabase in the core.
C. Use local files/JSONL as the long-term operational store.

Recommendation: A. It honors provider neutrality and permits verified persistence guarantees without confusing an adapter choice with domain semantics. B may be practical but makes the core vendor-dependent. C is inadequate for demonstrated multi-process transactions/recovery.

Consequences: A needs a schema, transaction model, migration and contract suite. B simplifies deployment decisions but increases coupling. C reduces infrastructure but leaves concurrency, durability and recovery risks unresolved.

Blocked dependencies: Durable execution, idempotency, audit, checkpoint/replay, backup/restore, recovery and production acceptance. RPO/RTO and retention targets need owner values.

## D-08 — Approve SOPS/age identity and secret delivery

Question: Which SOPS encryption recipients, authorized decryption identities, local/cloud workflows, rotation process and secret scopes are approved?

Options:
A. Use SOPS with age and separately scoped identities in each authorized environment; validate encrypted storage and decryption without exposing values.
B. Use an existing owner-authorized encryption backend with documented equivalent controls and approved interoperability.
C. Defer all secret-dependent integrations until this is resolved.

Recommendation: A, consistent with the stated mandatory SOPS invariant. B only if the owner explicitly authorizes an existing backend exception. C is the safe interim state; plaintext env files or hardcoded credentials are not options.

Consequences: A requires tool installation, recipient/key custody and secure operational workflow, all separately authorized. B requires a formal exception and parity proof. C blocks connected integrations but preserves confidentiality and avoids unsafe shortcuts.

Blocked dependencies: Any authenticated provider, Hermes, MCP, database, broker or deployment integration; secret-dependent acceptance tests.

## D-09 — Set performance and context-efficiency thresholds

Question: Which benchmark tasks, comparison baseline, tokenizer/provider, quality and governance-retention margins, and p50/p95 token/cost/latency thresholds define success?

Options:
A. Freeze an owner-approved benchmark suite and numerical target table before optimization claims.
B. Require measured improvement over a full-context baseline but set no minimum percentage.
C. Defer quantitative performance acceptance.

Recommendation: A. It makes “efficient” falsifiable and avoids cherry-picked comparisons. B provides a direction but allows negligible gains to pass. C is acceptable only as a temporary block, not as completion.

Consequences: A requires stable representative tasks and reproducible instrumentation. B permits benchmark launch sooner but lacks a meaningful threshold. C leaves optimization unverified.

Blocked dependencies: Context/token acceptance, cost/latency claims, scaling and production readiness.

## D-10 — Define external departmental functional scope and ownership

Question: What authoritative inventories and owners define Executive, finance/trading, engineering, legal, cybersecurity, publishing, gaming, accounting and tax functions and their allowed integrations?

Options:
A. Require department owner-approved capability inventory, jurisdiction, data classification and contract for each domain; integrate only after separate approval.
B. Limit first implementation to finance/trading and defer all other departments with explicit pending status.
C. Infer scope from existing role files, directories and connectors.

Recommendation: A for complete migration accounting; phase implementation by owner priority. B is a valid sequencing choice only if the other departments remain in the completion denominator. C is not adequate evidence of operational scope or readiness.

Consequences: A improves completeness but requires owner inputs and cross-system discovery. B accelerates a bounded pilot but blocks “across Stratagem” completion. C risks treating markers/configuration as deployed capabilities.

Blocked dependencies: Departmental parity, organization model, external service contracts, role assignment and overall denominator.

## D-11 — Establish MCP discovery and authorization ownership

Question: Who owns the canonical capability catalog, how discovery results are validated, and where every tool call is gated and audited?

Options:
A. HPCC owns the canonical capability/policy authority; MCP is discovery and transport; every invocation passes a central HPCC gate.
B. Treat MCP server listings or provider permissions as authorization.
C. Keep the pilot's two-capability allowlist as the permanent scope.

Recommendation: A. Discovery is not permission and provider-level access cannot represent tenant jurisdiction or owner approval. B creates a bypass. C is safe for a constrained pilot but does not cover Stratagem function scope.

Consequences: A requires route inventory and universal enforcement proof. B is smaller but unsafe and untraceable. C preserves a limited read-only prototype while leaving requested capabilities pending.

Blocked dependencies: Any capability integration, delegation, tool registry, authorization completeness and audit acceptance.

## D-12 — Define consequential execution and broker authorization boundary

Question: What approvals, approved SOP scope, independent risk controls and deployment gates are required before any consequential action or broker integration can be enabled?

Options:
A. Keep consequential capabilities denied until exact owner authority, applicable approved SOP, risk controls, adapter conformance, durable audit and separate operational approval are all verified.
B. Permit only read-only market/account data after a separate SOP and access approval.
C. Enable trading execution through HPCC based on the pilot interface or source-system permission.

Recommendation: A as the default architectural gate. B may be considered as a later, separately authorized integration slice. C is not recommended: permission cannot transfer by analogy and a port interface is not an execution control.

Consequences: A blocks execution pending evidence but preserves boundaries. B permits limited integration with narrower risk, still requiring explicit authorization. C creates direct financial and governance risk and conflicts with authority separation.

Blocked dependencies: Broker adapter, order/position lifecycle, risk enforcement, live tests, production integration and cutover.

## D-15 — Approve the functional completion denominator and exception authority

Question: What capability-level requirements, weights, criticality, evidence gates and exception/waiver authority determine completion percentages?

Options:
A. Freeze a versioned capability registry derived from the full source inventory and approved functional requirements; assign explicit weights and evidence gates; only the owner can approve exceptions.
B. Use equal weighting per functional capability with binary completion gates.
C. Use file, test or strategy counts as the denominator.

Recommendation: A, with B as the simplest initial scoring rule if the owner wants an immediately auditable percentage. C must be rejected: artifacts and test totals are not functional coverage.

Consequences: A enables risk-weighted reporting but needs owner approval and classification. B is transparent but can underweight critical capabilities. C yields a misleading completion percentage.

Blocked dependencies: Overall completion and readiness percentages, closure criteria and exception reporting.

## D-16 — Freeze repository/source provenance and clarify nested repository layout

Question: Which exact source worktree snapshot, including modified/deleted/untracked paths, is the migration baseline? What is the intended distinction between Git root `/root/home/Apps/hpcc` and application/project directory `/root/home/Apps/hpcc/hpcc`?

Options:
A. Preserve the current Git root; designate nested `hpcc/` as the application project and root README/docs as repository-level material, then record that layout and freeze a read-only source snapshot with provenance/checksums.
B. Treat Git root itself as the application and move/flatten nested project contents later under a separate approved migration.
C. Select a clean committed snapshot as the baseline and treat all dirty/untracked files as non-authoritative until individually approved.

Recommendation: A for current work because Git metadata and tracked paths confirm `/root/home/Apps/hpcc` is the repository root, while tracked project files are under `hpcc/` and repository-level README/docs are at root. This describes observed layout; the intended historical reason for nesting remains unproven. Do not move or flatten files without a separate directive. Freeze source provenance before migration.

Consequences: A keeps current paths stable and requires root-vs-project documentation. B may simplify a future package layout but risks broad path churn and broken references. C provides reproducibility but may omit legitimate in-progress source requirements; owner must explicitly disposition every excluded dirty/untracked artifact.

Blocked dependencies: Source denominator, component provenance, migration mapping, reproducible parity review and any source-to-target migration/cutover.

## Proposed functional completion denominator

Do not use raw file counts. After D-15 approval, define a versioned registry of atomic functional requirements/capabilities. Each row must specify: unique requirement ID; authoritative source and source owner; observable precondition/input; expected behavior and output; authority/risk invariant; relevant tenant/department/position; dependencies; HPCC destination contract; integration boundary; acceptance test/evidence; criticality/weight; disposition; status; and owner-approved exception if applicable.

Derive rows from (1) source runtime/data/strategy/governance behavior, (2) agent/department responsibilities, (3) integrations and operational services, and (4) security, persistence, observability, recovery and validation requirements. Keep strategy counts as a separate sub-ledger: 101 documented entries, with status fields for claimed implementation, code evidence, active-index registration, gates/dependencies, tests, execution/risk relationship and HPCC equivalence. Do not multiply raw strategy count by file count.

Recommended initial scoring: count a capability complete only when its approved behavior is implemented, integrated at its required boundary, passes mapped functional/security tests, and has evidence. Weight each capability by owner-approved criticality; if weights are not approved, report a binary closed/total count but do not call it a weighted completion percentage. Scaffolding and local pilot tests can support lower evidence states but cannot satisfy integration or production acceptance.

## Work that can start after baseline approval

Can begin under a separate implementation authorization once D-01, D-03, D-04, D-05 and D-15 are resolved: define canonical types/contracts and schema validation; implement the position/hierarchy resolver; implement source authority/version metadata and context-manifest contracts; build deterministic context compilation with provenance and a provider-tokenizer seam; formalize the central default-deny authorization interface and test harness; create a mapping/validation harness for the 101 strategy rows without executing or changing trading behavior; add local-only unit/contract tests and requirements-to-evidence links.

Remaining HPCC work within the owner-authorized scope is sequenced in `HPCC-IMPLEMENTATION-PLAN.md`; live trading, production deployment/cutover, GitHub Actions, and interruption of existing services remain prohibited without their separate authorization.

The owner directive ratified the architecture and authorized routine engineering implementation plus local, non-production testing in dependency order. Each action must stay within this scope, preserve existing work, follow applicable procedures, and avoid live trading, deployment/cutover, GitHub Actions, and service interruption.
