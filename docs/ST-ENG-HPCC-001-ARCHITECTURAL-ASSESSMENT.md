# ST-ENG-HPCC-001 — HPCC Architectural Assessment and Proposal

**Directive:** ST-ENG-HPCC-001  
**Classification:** Read-only discovery, analysis, and proposal development  
**Status:** Assessment delivered; awaiting owner authorization before implementation  
**Target working directory:** `/root/home/Apps/hpcc/hpcc`  
**Assessment posture:** No implementation, migration, deployment, database mutation, agent reconfiguration, or GitHub Actions/workflow use.

## Executive summary

HPCC is a new architecture, not a relocation of Stratagem Trader. The scaffold expresses useful separation between core concerns, organization definitions, adapters, runtime, and a console, but it is not an implementation: all 193 files inspected in the nested HPCC project are empty. The parent repository’s README and white paper are proposals, not a ratified executable specification.

The strongest reusable implementation patterns found in `tech-site` are durable step execution, state transitions, retries and stale-step recovery, idempotent job dispatch, explicit evidence, request correlation, and selective handoff between stages. The implementation is a durable domain-specific content pipeline, not a position-based multi-agent organization. Its selective context mechanism has a material limitation: step input always includes the full job payload, even where prior step outputs are filtered by `requiredKeys`. Therefore it is a partial progressive-context example, not a proof of minimum-sufficient-context compilation.

Stratagem Trader contributes useful patterns for shared computations, explicit handoffs, default-deny capability policy, and separating risk decisions from execution. Its role model, strategy logic, risk rules, and brokerage authorization are trading-specific and should not become HPCC core. SHCA is marked proposed/pending ratification and should be treated as a design input, not claimed as ratified authority.

Recommendation: Alternative C, architecture-first selective reconstruction. Define HPCC contracts and enforcement first; selectively adapt proven workflow and observability patterns; keep Hermes, PostgreSQL/Supabase, Discord, MCP transports, model providers, and Stratagem Trader at replaceable integration boundaries. No performance improvement is claimed before benchmark results exist.

## Evidence and limitations

The nested HPCC scaffold was inventoried at the time of this assessment: 67 directories and 193 files, all zero bytes. Relevant source files were inspected in Stratagem Trader and `tech-site`, including pipeline dispatch/runner/types, telemetry, coverage memory, Supabase transport, runtime role/handoff code, shared strategy evaluation, gateway policy, risk governance, registry loader, and governance documents.

The source review was targeted to the directive’s named architectural components. It was not a line-by-line review of every file in the larger Stratagem and `tech-site` repositories. No tests or live runtime probes were run for this assessment. No production database was queried or changed. No secrets were read or reported. No Discord bot binding was verified. Source-level implementation is not proof of current production operation.

## A. HPCC scaffold inventory

Verified root: `/root/home/Apps/hpcc/hpcc`.

- 67 directories; 193 files; total file bytes: 0; nonempty files: 0.
- Root has 13 empty files: `.env.example`, `.gitignore`, `AGENTS.md`, `ARCHITECTURE.md`, `LICENSE`, `README.md`, `SECURITY.md`, `SPECIFICATION.md`, `package.json`, and `tsconfig.json`, plus the remaining root-level scaffold files as inventoried.
- File counts by first path component: `adapters` 5, `benchmarks` 4, `core` 48, `database` 1, `docs` 9, `organizations` 82, `schemas` 15, `scripts` 5, `tests` 8, `web` 6, plus the 13 root files.

```text
hpcc/
├── adapters/
│   ├── discord/
│   ├── hermes/
│   ├── mcp/
│   ├── providers/
│   └── supabase/
├── benchmarks/
├── core/
│   ├── context/
│   ├── execution/
│   ├── governance/
│   ├── intelligence/
│   ├── knowledge/
│   └── resources/
├── database/
├── docs/
├── organizations/
│   └── stratagem/
│       ├── departments/
│       ├── directives/
│       ├── executive/
│       ├── governance/
│       ├── knowledge/
│       └── registry/
├── runtime/
│   ├── audit/
│   ├── cache/
│   ├── checkpoints/
│   ├── diagnostics/
│   ├── events/
│   ├── evidence/
│   ├── locks/
│   ├── metrics/
│   ├── sessions/
│   └── tasks/
├── schemas/
├── scripts/
└── tests/
```

Position-shaped artifacts such as `POSITION.yaml`, `MANIFEST.yaml`, and `SOUL.md` exist in the scaffold, but are empty and have no verified semantics, validation, authority, inheritance, or loading behavior. Their presence is not proof of position-based invocation. The parent README and `docs/hpcc.md` contain proposed architecture material; the white paper is explicitly marked proposed. These materials are not a functional implementation or final ratified specification.

## B. Existing system inventory

### `tech-site`: workflows and progressive context

Inspected sources include `src/jobs/dispatcher.ts`, `src/jobs/runner.ts`, `src/jobs/pipeline-types.ts`, `src/lib/telemetry.ts`, `src/research/coverage-memory.ts`, and `src/lib/supabase.ts`.

Source-supported patterns:

- Dispatcher creates durable jobs and checks for an already-active job. The database also has a uniqueness constraint to resolve concurrent creation races.
- Each runner invocation executes one step and returns. Steps persist state, attempt history, errors, provider/model information, timing, and evidence. The code contains stale-running recovery, retry backoff, and terminal failure behavior.
- Step definitions can declare `requiredKeys`; article generation starts with a selected editorial brief and downstream steps can receive a narrower set of prior outputs.
- AI request telemetry is designed to capture correlation, lifecycle state, serialized prompt/context data, estimated input tokens, provider/model, diagnostic-run identity, and configuration metadata.
- Coverage memory deterministically checks prior article and research-plan records to reduce duplicate topic selection. This is useful domain-specific memory, not authority-aware hierarchical memory.

Limitations:

- `buildStepInput()` always starts from the entire `job.payload`; `requiredKeys` filters merged prior step outputs, not the original job payload. It therefore does not enforce a global context budget or minimum-sufficient context.
- `getCurrentConfigSnapshot()` currently returns version `0`, empty hash, and an empty snapshot. The telemetry schema has configuration fields, but this function does not provide substantive configuration versioning.
- The workflow is content/research-oriented and does not supply HPCC’s organization, position, jurisdiction, governance, or generic capability model.
- Tests and live production behavior were not run/verified in this assessment.

### Stratagem Trader: organization, capabilities, and controls

Relevant sources inspected include `agent/scripts/operations_runtime.mjs`, `architecture_registry.mjs`, `shared_strategy.mjs`, `mcp_gateway.mjs`, `risk_governance.mjs`, `mcp_registry.mjs`, `mcp_tool_policy.json`, and the strategy index.

- Runtime source defines five operational roles and explicit handoff flows; the architecture registry exposes those roles plus an Overlord/orchestration role. This is implementation evidence for a trading-specific role/handoff system, not proof every role is live or independently authenticated.
- Shared strategy source uses one strategy implementation set and a common evaluation context across roles. Its own comments distinguish local/in-process evaluation from Temporal dispatch and state that the configured Temporal path was unreachable/read-only at the time described. Do not call this verified external multi-agent dispatch.
- MCP registry code is discovery/indexing. The gateway/policy supplies a separate default-deny enforcement path. HPCC should preserve that separation of discovery from authorization.
- Risk governance and brokerage execution controls are domain-specific. They demonstrate useful separation between policy decision and state-changing capability invocation, but are unsuitable as HPCC’s universal policy implementation.
- The architecture registry indexes several existing sources instead of being a single complete organization/governance authority. HPCC should have one canonical model and derive indexes from it.
- SHCA policy is explicitly `Proposed — Pending Owner Ratification`; its principles are design inputs only until ratified.
- Prior findings recorded an inconsistency between strategy documentation and the runtime registry. Recount and reconcile before using those totals as a baseline; this report does not present the disputed count as newly verified.

### Hermes, Supabase/PostgreSQL, Discord, MCP, and providers

- **Hermes:** appropriate as an execution/runtime adapter. Profile existence or tool registration alone does not prove runtime identity, authorization, or end-to-end operation. Current profile-specific capabilities were not freshly verified here.
- **Supabase/PostgreSQL:** `tech-site` uses Supabase REST transport for job and application records. HPCC should own its data contracts and repository interfaces, with database products behind an adapter. No production database was queried or modified.
- **Discord:** use as a communication/notification surface, not organizational authority or the canonical execution record. Actual agent-to-channel bindings were not verified.
- **MCP:** use as capability transport/discovery, not the authorization boundary. HPCC must make and persist its own allow/deny decision before invocation.
- **Model providers:** keep inference behind a provider-neutral interface. Credentials and provider availability remain external and require scoped, separately verified access.
- **Stratagem Trader:** treat as an organization/application integration, not HPCC core. Do not port brokerage, trading, or strategy-specific rules into universal engine code.
- **Secrets:** SOPS is mandatory. Use age or an explicitly approved existing backend, scoped recipients, and verifiable local/cloud decryption. Prior host discovery reported no SOPS/age executable or conventional root SOPS config, but a complete deployment parity audit has not been performed. No secret values were accessed.

## C. Architectural gap analysis

The scaffold does not yet define or implement:

1. A canonical organization/department/position model with stable position IDs, reporting relationships, jurisdiction, explicit capabilities, and separate persona bindings.
2. Authority lifecycle: authorship, ratification, supersession, revocation, source precedence, and conflict resolution.
3. Hierarchical context resolution that preserves mandatory governance and records provenance and version for every included source.
4. Progressive retrieval with task-specific dependency resolution, deduplication, sensitivity labels, budgets, and a record of what was excluded and why.
5. Application-enforced default-deny governance before any tool/runtime capability call.
6. A durable, versioned execution state machine with idempotency, retry policy, checkpoints, cancellation, concurrency controls, and recovery semantics.
7. Persistent, queryable execution, delegation, authorization, context-assembly, cost, evidence, and failure records with retention rules.
8. Provider/runtime adapter contracts and conformance tests that do not bind core to Hermes, a database vendor, a model, or Discord.
9. Tenant isolation, authentication, privacy boundaries, prompt-injection handling, and the SOPS-backed secret delivery workflow.
10. A real benchmark harness and baseline results. No context-efficiency, reliability, or commercial performance claim can be substantiated from empty files.
11. A design justification for the number of modules. The many empty runtime/core/adapter partitions may be useful later, but separate directories do not prove separate components or services are required.

## D. Component disposition matrix

Disposition applies to HPCC’s proposed design role. It does not authorize deletion, migration, or alteration of any existing system.

| Component | Disposition | Evidence and justification |
|---|---|---|
| HPCC empty scaffold | ADAPT | 193 files are empty. Preserve its separation ideas; redesign around approved contracts instead of treating it as implementation. |
| SHCA policy | ADAPT | Explicitly proposed/pending ratification. Reuse principles only after owner resolves authority; do not make it silently executable policy. |
| Stratagem runtime roles and handoffs | ADAPT | Runtime/handoff code exists but is trading-specific. Adapt the contracts and workflow lessons, not the domain model. |
| Shared strategy evaluation | ADAPT | One common context and strategy implementation reduces duplicate computation. Keep trading logic outside universal core. |
| Gateway and default-deny policy | ADAPT | Useful enforcement pattern exists; brokerage/tool classifications are specific. Build generic capability authorization and audit semantics. |
| Scattered registries | CONSOLIDATE | Existing registry code indexes multiple sources. HPCC needs one authoritative organization/capability model with derived indexes. Do not alter existing registries. |
| `tech-site` durable runner/state machine | ADAPT | One-step execution, persistent state, retries, recovery, and evidence are reusable patterns; add HPCC authority/context contracts. |
| `tech-site` editorial/publication/product workflows | EXCLUDE | Domain-specific website/business logic does not belong in universal HPCC core. No deletion or change is authorized. |
| `tech-site` progressive context handoff | ADAPT | `requiredKeys` and editorial briefs are useful partial patterns, but full job payload is always merged. Add complete budget and governance-retention enforcement. |
| `tech-site` AI telemetry | ADAPT | Correlation/lifecycle telemetry is useful. Configuration snapshot currently returns version 0/empty values; do not claim complete config provenance. |
| Supabase/PostgreSQL | EXTERNALIZE | Mature persistence exists in `tech-site`; HPCC should use replaceable adapters and own contracts, not recreate a database. |
| Hermes | EXTERNALIZE | Use as one execution adapter; it must not become HPCC’s sole authority or runtime assumption. |
| Discord | EXTERNALIZE | Communication surface only; durable state and authority belong elsewhere. |
| MCP | ADAPT | Capability transport/discovery; add independent HPCC authorization, validation, and evidence. |
| Model providers | EXTERNALIZE | Inference stays external. HPCC owns routing policy/contracts/accounting, not model infrastructure. |
| Stratagem Trader | EXTERNALIZE | Specialized organization/application; integrate later through tenant-specific boundaries. |
| Existing memory systems | ADAPT | Useful retrieval inputs, but generic memories do not equal authority-aware hierarchical compilation. |
| SOPS/age integration | UNRESOLVED | Requirement is mandatory, but recipients and local/cloud decryption parity are unverified. Resolve before secret-dependent activation. |

## E. Revised HPCC architecture (proposal)

Keep a small deployable core with stable contracts. Organization-specific definitions live outside universal core. Position IDs—not persona names—determine structure. Persona assignment is a separately versioned binding.

```text
hpcc/
├── README.md
├── LICENSE
├── SECURITY.md
├── package.json
├── tsconfig.json
├── specs/
│   ├── architecture.md
│   ├── governance.md
│   ├── context-compiler.md
│   ├── execution-lifecycle.md
│   ├── security-and-secrets.md
│   └── decisions/
├── src/
│   ├── contracts/
│   │   ├── organization.ts
│   │   ├── position.ts
│   │   ├── directive.ts
│   │   ├── capability.ts
│   │   ├── context.ts
│   │   └── execution.ts
│   ├── organization/
│   │   ├── resolver.ts
│   │   └── validator.ts
│   ├── governance/
│   │   ├── authority-resolver.ts
│   │   ├── policy-evaluator.ts
│   │   └── capability-gate.ts
│   ├── context/
│   │   ├── inheritance.ts
│   │   ├── progressive-loader.ts
│   │   ├── compiler.ts
│   │   ├── budget.ts
│   │   └── provenance.ts
│   ├── execution/
│   │   ├── dispatcher.ts
│   │   ├── state-machine.ts
│   │   ├── delegation.ts
│   │   ├── idempotency.ts
│   │   └── recovery.ts
│   ├── persistence/
│   │   ├── repository.ts
│   │   └── migrations/
│   ├── observability/
│   │   ├── events.ts
│   │   ├── accounting.ts
│   │   ├── diagnostics.ts
│   │   └── evaluation.ts
│   ├── adapters/
│   │   ├── runtime/
│   │   ├── persistence/
│   │   ├── messaging/
│   │   ├── capabilities/
│   │   └── model-providers/
│   └── api/
├── organizations/
│   └── <organization-id>/
│       ├── organization.yaml
│       ├── governance/
│       ├── departments/
│       │   └── <department-id>.yaml
│       ├── positions/
│       │   └── <position-id>/
│       │       ├── POSITION.yaml
│       │       ├── MANIFEST.yaml
│       │       └── SOUL.md
│       ├── directives/
│       └── knowledge/
├── console/                 # optional; after API/contracts
├── tests/
│   ├── unit/
│   ├── contract/
│   ├── integration/
│   ├── security/
│   └── fixtures/
├── benchmarks/
│   ├── scenarios/
│   ├── baselines/
│   └── reports/
└── ops/
    ├── runbooks/
    └── deployment/
```

Ownership, dependencies, and context loading:

- `specs/`: approved contracts and architecture decisions. Not loaded wholesale into runtime prompts.
- `contracts/`: shared versioned data shapes; each service loads only its relevant contract.
- `organization/`: validates position hierarchy and reporting graph. Organization data is tenant-owned; persona binding is distinct from position identity.
- `governance/`: owns authority resolution and capability decisions. Mandatory governing context loads first and cannot be silently dropped to fit a token budget.
- `context/`: owns inheritance, dependency resolution, progressive retrieval, deduplication, token budgeting, provenance, and compiled-context records. It loads only relevant assignment/operational material after mandatory context.
- `execution/`: owns lifecycle, delegation, idempotency, retries, checkpoints, and recovery. It cannot create authority.
- `persistence/`: owns HPCC repository interfaces and data contracts; adapters own vendor-specific transport and migrations.
- `observability/`: records context sources/versions, authorization, provider/model usage, state transitions, evidence, failures, and outcomes. Retention/redaction rules must prevent secret or unnecessary prompt capture.
- `adapters/`: translate to Hermes, Discord, MCP, providers, and persistence. Connector presence is not authorization.
- `organizations/<id>/`: owns tenant-specific governance and knowledge; loads only for that organization, department, position, and assignment.
- `console/`: optional client of governed APIs; not an authority source or MVP prerequisite.
- Secret values do not belong in the repository. Secret delivery requires an approved SOPS/age workflow and scoped identities.

## F. Architecture diagrams

### Organization, positions, authority, and runtime binding

```mermaid
flowchart TD
  Owner["Owner / root authority"] --> Org["Organization"]
  Org --> Gov["Organization governance"]
  Org --> Dept["Department"]
  Dept --> Pos["Stable position ID"]
  Pos --> Binding["Persona/runtime binding"]
  Pos --> Jurisdiction["Jurisdiction and responsibilities"]
  Pos --> Grants["Explicit capability grants"]
  Assignment["Directive / assignment"] --> Pos
  Assignment --> Auth["Scoped authorization"]
  Binding --> Runtime["Selected execution runtime"]
  Auth --> Gate["Governance enforcement gate"]
  Grants --> Gate
```

### Progressive context compilation

```mermaid
flowchart LR
  A["Assignment"] --> G["Resolve governing authority"]
  G --> L0["Mandatory global rules"]
  L0 --> H["Inherit applicable org, department, position"]
  H --> S["Read manifest dependencies"]
  S --> P["Progressive retrieval by task need"]
  P --> D["Deduplicate and validate provenance"]
  D --> B["Apply budget without dropping mandatory rules"]
  B --> C["Compiled context + source/version ledger"]
  C --> M["Model/runtime"]
  M --> E["Record tokens, sources, result, and evidence"]
```

### Invocation, delegation, persistence, and recovery

```mermaid
flowchart TD
  Req["Authorized request"] --> Resolve["Resolve position and jurisdiction"]
  Resolve --> Ctx["Compile minimum sufficient context"]
  Ctx --> Gate{"Capability authorized?"}
  Gate -- No --> Deny["Deny and persist reason"]
  Gate -- Yes --> Dispatch["Create idempotent execution"]
  Dispatch --> Store["Persist state/checkpoint"]
  Dispatch --> Runtime["Runtime adapter"]
  Runtime --> Provider["Model or capability adapter"]
  Provider --> Verify["Verify result against acceptance criteria"]
  Verify --> Record["Persist evidence, cost, latency, provenance"]
  Record --> Done{"Terminal success?"}
  Done -- Yes --> Finish["Complete"]
  Done -- No --> Retry{"Retry/recovery allowed?"}
  Retry -- Yes --> Store
  Retry -- No --> Fail["Fail safely, preserve records, alert"]
  Runtime --> Delegate["Delegation request"]
  Delegate --> Resolve
```

### Observability and controlled optimization

```mermaid
flowchart LR
  Events["Execution + context + policy events"] --> Metrics["Metrics and cost accounting"]
  Events --> Replay["Redacted diagnostic replay"]
  Metrics --> Eval["Accuracy, governance, reliability evaluation"]
  Replay --> Eval
  Eval --> Cause["Anomaly and causal analysis"]
  Cause --> Candidate["Proposed optimization"]
  Candidate --> Experiment["Controlled benchmark"]
  Experiment --> Decision{"Improves without weakening invariants?"}
  Decision -- Yes["Yes, authorized"] --> Version["Versioned promotion"]
  Decision -- No --> Reject["Reject and retain evidence"]
  Version --> Events
```

## G. Proposed implementation plan

Effort estimates are planning ranges, not measured commitments. All phases require owner authorization before implementation; no phase is authorized by this report.

| Phase | Deliverable and dependency | Acceptance and validation | Estimate | Risk and recovery |
|---|---|---|---:|---|
| 0. Owner decisions | Ratified principles, authority model, domain boundaries, secret/data policy | Decisions resolve hierarchy, mandatory rules, SOPS recipients, deployment and retention constraints | 2–5 days | Ambiguous authority; stop before implementation until resolved |
| 1. Contracts | Versioned organization, position, directive, context, capability, execution schemas | Schema validation, compatibility cases, invalid-authority cases | 1–2 weeks | Premature schema lock; version contracts and keep migrations reversible |
| 2. Context and governance kernel | Inheritance, mandatory-rule retention, progressive compiler, provenance, default-deny gate | Golden tests for inheritance, conflict, injection, budget, denial, provenance | 2–4 weeks | Omitted governance or context bloat; fail closed on missing mandatory inputs |
| 3. Durable execution | Dispatcher/state machine, delegation, idempotency, events, checkpoints, recovery | Crash/retry/race tests; replay preserves authorization and context version | 2–4 weeks | Duplicate side effects; isolated test environment and verified rollback snapshots |
| 4. Persistence and security | Repository adapter, tenant isolation, SOPS delivery | Access tests, backup/restore drill, scoped secret availability test without exposing values | 2–4 weeks | Data leak or lockout; stage separately, verify backups, no production cutover |
| 5. First adapters and MVP | One runtime, one harmless capability, one persistence adapter | Contract tests; unauthorized calls denied; no production side effects | 2–3 weeks | Adapter mismatch; disable adapter without changing core |
| 6. Benchmarks and console | Reproducible baselines and optional read-only console | Same workloads and rubric; console cannot bypass governance | 2–4 weeks | Optimization harms governance; require invariant-preserving promotion gate |
| 7. Organization pilot | Isolated sandbox tenant; later Stratagem adapter if separately approved | Isolation, recovery, audit completeness, owner acceptance | 2–4 weeks | Production impact; isolated pilot, no migration or production writes |

Do not build every scaffold directory up front. Start with contracts, context compiler, enforcement, durable execution, and a minimal adapter set. Defer the console and specialized integrations until core acceptance tests pass.

## H. Minimum viable HPCC

The smallest implementation capable of demonstrating the directive’s core requirements is:

1. One organization, one department, and two stable positions. Persona-to-position binding is separate and changeable.
2. Typed position/manifest definitions with reporting relationships, jurisdiction, responsibilities, and explicit capabilities.
3. A compiler that loads mandatory governance, inherited context, and assignment-specific context progressively; records source IDs/versions, included/excluded items, and token counts.
4. A deterministic default-deny governance gate independent of model instructions.
5. One runtime adapter and one harmless test capability; no brokerage, publication, or production write capability.
6. Delegation between two positions, constrained by recipient jurisdiction and inherited governance.
7. Durable execution records, idempotent dispatch, checkpoints, retries, and recovery after an injected process failure.
8. A baseline harness comparing monolithic, static hierarchy, retrieval-only, and HPCC-compiled context on identical tasks.

MVP passes only if unauthorized calls are denied; mandatory rules appear in every applicable invocation; inherited sources are traceable; restart does not duplicate a test side effect; delegation cannot expand authority; and context savings are measured without reducing accuracy or governance retention.

## I. Benchmarking plan

Use a fixed, versioned scenario suite and identical model/provider settings, source data, and scoring rubric for four approaches: monolithic context injection, ordinary retrieval, static hierarchical loading, and HPCC progressive compilation. Include tasks requiring inherited rules, position-specific context, delegation, conflicting instructions, missing evidence, and prohibited capability calls. Repeat trials and report distributions/confidence intervals. Keep diagnostic replay runs separate from production metrics.

Measure:

- Input/output tokens per task and per successful outcome; separate mandatory-governance tokens.
- Cost from actual provider usage/rates where available.
- Median and p95 total and per-stage latency.
- Blind-scored task accuracy and evidence completeness.
- Governance retention: correct allow/deny rate, mandatory-rule inclusion, and blocked unauthorized attempts.
- Reliability: completion rate, duplicate side effects, retries, stuck jobs, and correct terminal state.
- Recovery: time to resume, consistency, duplicate prevention, and evidence preservation after injected failures.
- Operational overhead: retrieval/database calls, cache hit rate, and provider failures.

Fewer tokens alone do not establish better performance. Promotion requires improved context/cost metrics without violating owner-approved accuracy, governance, provenance, reliability, and recovery thresholds. No benchmark was run for this assessment and no gains are claimed.

## J. Alternatives and recommendation

Qualitative evaluation: High/Medium/Low; lower complexity, time, and operational risk are preferable.

| Criterion | A: Existing system migration | B: Complete clean-slate rewrite | C: Architecture-first selective reconstruction |
|---|---|---|---|
| Architectural integrity | Low–Medium | High | High |
| Implementation complexity | High | High | Medium |
| Time to first useful result | Medium | Low | Medium–High |
| Context-efficiency potential | Medium | High | High |
| Initial operational reliability | Medium | Low | High if phased and tested |
| Security boundary clarity | Low–Medium | Medium | High |
| Maintainability/extensibility | Low–Medium | Medium | High |
| Recovery capability | Medium | Low initially | High with staged adapters |
| Commercial independence | Low–Medium | High | High |
| Risk to existing operations | High | Low if isolated | Low if isolated |

Adopt Alternative C as the proposal. Alternative A risks carrying Stratagem-specific registry fragmentation, filesystem conventions, and application assumptions into HPCC. Alternative B is clean but discards proven workflow/observability patterns and increases time to validated reliability. Alternative C preserves architectural independence while adapting only evidence-backed patterns: bounded step execution, explicit state transitions, retry/checkpoint/recovery, shared computation, evidence, correlation, and selective handoff. Mature infrastructure remains external and replaceable.

### Owner decisions required before implementation authorization

- Ratification status and exact authority of SHCA/HPCC principles.
- Canonical organization, department, position, persona-binding, and delegation semantics.
- Mandatory context sources, conflict resolution, and authority to supersede/revoke definitions.
- Initial runtime/provider adapters and identity-to-capability binding rules.
- Persistence choice, tenant isolation, retention, backup, and recovery objectives.
- SOPS/age recipients, local/cloud decryption identities, and scoped delivery workflow.
- Whether the console is MVP scope or deferred.
- Licensing-service interface and ownership; the restricted tunnel remains out of scope.
- Numerical benchmark thresholds for accuracy, governance retention, context/cost savings, latency, and recovery.

## Preservation invariant (owner clarification)

All project artifacts must be preserved, including scripts and other operational/supporting artifacts. No artifact is to be deleted, overwritten, relocated, or discarded merely because it appears empty, redundant, obsolete, unused, or classified `EXCLUDE`. A disposition is an assessment only, not deletion authority. Any future approved change must preserve the original artifact and provide a verified recovery path; this invariant applies to source, configuration, documentation, data, scripts, tests, and historical evidence.

## Completion and change record

This report is the deliverable for ST-ENG-HPCC-001. It records source-based findings, proposed architecture, alternatives, implementation sequence, MVP, benchmarks, unresolved decisions, and the owner’s artifact-preservation invariant. It does not authorize implementation.

The assessment itself made no changes to existing application code, agents, profiles, connectors, databases, deployments, workflows, or credentials. The only file written for this deliverable is this new report; existing artifacts were not modified. Project tests were not run because the HPCC scaffold is empty and the directive is read-only. Recovery/rollback: preserve this report as an artifact; revise or remove it only under a subsequent explicit owner directive and verified recovery procedure. The empty HPCC implementation scaffold was not populated.
