# HPCC Research-Scope and Provenance Audit

Status: Active provenance and scope reconciliation record, amended by owner clarification supplied after this audit was drafted. Owner clarification establishes that limited tech-site research was authorized for agent-management architecture and operational efficiencies, but not for application purpose or functional requirements. This audit does not alter historical evidence, source implementation, pilot code, or canonical baseline files. The reference project was not inspected during this audit.

## Owner amendment and supersession

The owner subsequently clarified that tech-site inspection was authorized for the limited purpose of studying agent-management architecture and demonstrated operational efficiencies: orchestration/coordination, dispatch/execution, context and token optimization, memory/retrieval, task segmentation/handoffs, telemetry/resource accounting, and related mechanisms. The owner expressly excluded tech-site's application purpose, website/UI, publishing operations, and business-specific requirements from HPCC functional requirements. This clarification supersedes the prior assumption in the initial version of this audit and the overbroad characterization in `HPCC-SOURCE-BOUNDARY-CORRECTION.md` that all tech-site-derived analysis was unauthorized. D-13 and D-14 remain rejected and out of scope per the owner amendment.

Accordingly, technical mechanisms in the historical assessment are not contaminated merely because they were informed by tech-site. They are authorized research inputs, not automatic HPCC requirements or proof of fitness. The historical report remains unchanged. Preserve legitimate architectural findings, independently assess applicability against HPCC principles and Stratagem functional needs, and exclude the unrelated application's purpose and domain functionality.

## Scope and method

Authorized inspection scope for this audit: `/root/home/Apps/hpcc` and `/root/home/Apps/stratagem-trader`. The HPCC repository is the target; Stratagem Trader is the authorized functional source. No files in the Stratagem Trader repository were changed. The working trees were already dirty; no cleanup, synchronization, staging, or commit was performed.

The evidence reviewed was the prior assessment, existing source-boundary correction, current architecture/specification, implementation plan, owner-decision register, acceptance registry, source traceability register, baseline assessment, secrets/access report, and pilot-readiness report. A text search across the HPCC repository for explicit unauthorized-project references and distinctive cited component terms returned matches only in the historical assessment and this correction record. Text search cannot prove the absence of unrecorded conceptual influence.

## 1. Authorized research findings in the historical assessment

`docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md` is preserved unchanged as historical evidence. Its explicit external-source references and derived content are:

- Lines 13, 21, 23: external project identified as evidence and basis for recommendations/scope claims.
- Lines 79–96: dedicated external workflow/context section; runner, dispatch, payload filtering, telemetry, and memory claims.
- Lines 113 and 148–152: external-project-derived persistence and component disposition recommendations.
- Lines 161–263: proposed directory structure and component ownership/dependency model. This is a proposed architecture in the historical report, not authorized source evidence.
- Lines 341–419: proposed phases, MVP, benchmarks, alternatives, and owner-decision requests. These are not current requirements or decision authority.

Disposition: the described agent-management and optimization findings fall within the authorized research topics, subject to independent applicability review. They are proposals/research evidence, not requirements or proof of HPCC fitness. Website, UI, publishing, and business-specific functionality are excluded from HPCC functional scope. Keep the report byte-for-byte as historical evidence; the owner amendment and `HPCC-OWNER-AMENDMENT-TECH-SITE-SCOPE.md` supersede the earlier overbroad claim that the research itself was unauthorized.

### 2. Active baseline references and possible indirect influence

Current `ARCHITECTURE.md`, `SPECIFICATION.md`, `HPCC-IMPLEMENTATION-PLAN.md`, `HPCC-OWNER-DECISIONS.md`, `HPCC-ACCEPTANCE-CRITERIA.md`, and `HPCC-SOURCE-TRACEABILITY.md` contain no explicit external-project name or cited external paths in the searched text. This is not sufficient provenance proof for every requirement.

Potentially overlapping concepts requiring provenance confirmation before implementation are:

- Bounded workflow steps, job/runner separation, retries, idempotency, checkpoints, recovery, telemetry, and persistent workflow state.
- PostgreSQL/Supabase as a persistence implementation and provider-independent repository contracts.
- Progressive context filtering, dependency retrieval, context provenance, and token measurement.

The prior report also discussed similar mechanisms within the authorized research scope. This creates a provenance-and-applicability review task, not a finding of unauthorized contamination. The current documents attribute requirements to the owner-ratified HPCC directive and, for functional coverage, to Stratagem Trader. Verify each candidate against its exact authority and independently justify whether the research mechanism is appropriate; resemblance does not establish adoption or origin.

Disposition: retain these requirements only where the exact owner directive or an exact authorized Stratagem source behavior supports them. Do not cite the historical assessment as authority. Until that row-level check is recorded, mark the affected requirement's provenance `OWNER-DIRECTIVE-VERIFIED` only when directive text is available, `STRATAGEM-SOURCE-VERIFIED` only when a source path and behavior are cited, otherwise `PROVENANCE-UNRESOLVED`; unresolved requirements are not implementation authority.

### 3. Implementation-plan and acceptance impact

The historical assessment's phase ordering, MVP list, benchmark proposals, and dispositions remain proposals, not authority. Its agent-management mechanisms may be considered because the owner authorized that research; application-specific website, UI, publishing, and business functionality remain excluded. Current acceptance criteria and plan details must be grounded in the owner directive, Stratagem behavior, or independently approved design rationale. The owner-ratified 70% token threshold remains authoritative to the extent directly stated by the owner; measurement details still need evidence-backed definition.

Disposition: no acceptance result or completion claim may treat reference-project behavior as proof of HPCC functionality or Stratagem parity. Authorized research may inform a design rationale when its exact evidence and limits are identified; acceptance still requires HPCC tests and source-functional evidence. Existing estimates and proposed tests are proposals, not acceptance evidence. Review criteria and dependencies individually to distinguish owner mandates, Stratagem-derived functional requirements, approved design choices, and unapproved assumptions.

### 4. Directory structure and dependencies

The historical assessment's proposed `specs/`, `src/`, and `console/` tree (lines 161–248) is not an authorized HPCC directory plan. The active baseline currently describes modules and integration boundaries, including PostgreSQL/Supabase and a lightweight HPCC-native workflow. Those choices must be anchored in the ratified owner directive, the actual HPCC scaffold/pilot, or authorized Stratagem behavior—not the historical assessment.

No directory, dependency, or package change was made by this audit. No new directories or dependencies were created. Existing HPCC layout and dependencies remain untouched pending provenance and component-disposition review.

### 5. Existing HPCC implementation

The pilot-readiness report lists implementations in `pilot/src/` and tests in `pilot/tests/`; the assessment does not establish whether individual pilot components adopted any specific research mechanism. No code-level provenance was established in this audit. It would be unsupported to label individual pilot modules either research-derived or independent solely from functional resemblance.

Disposition: freeze the pilot for this provenance review; preserve every file and its historical evidence. Do not migrate, refactor, delete, or canonize any component solely because it appeared in the research assessment. Before each component is reused or changed, record its exact behavior, owner/Stratagem source or ratified directive, research influence if any, independent applicability rationale, tests, and authorized disposition. If no authorized source supports the behavior, keep it as historical/prototype material and seek owner direction rather than assuming it belongs in the active baseline.

## Repository state and preservation

At audit time, `/root/home/Apps/hpcc` was on `main`, two commits ahead of `origin/main`, with modified architecture/specification files, deleted tracked zero-byte `hpcc/web/` scaffold files, and numerous untracked docs and pilot files. No changes were made to these existing paths. `/root/home/Apps/stratagem-trader` was also extensively dirty; it was inspected read-only and not altered. This report is a new additive file only.

The six deleted tracked zero-byte `hpcc/web/` paths are not treated as evidence of any unauthorized application's requirements. This audit does not restore them, delete other artifacts, or infer that they should exist. No Git operations beyond read-only status/diff/log inspection were performed.

## Required remediation gate

1. Keep the historical assessment and earlier correction as evidence; apply this owner amendment as superseding authority on research scope.
2. Preserve legitimate authorized research findings while keeping them distinct from functional requirements and acceptance evidence.
3. Review the active FRs, ACs, architecture constraints, dependencies, and plan steps against the exact owner directive and Stratagem source paths. Mark a row `PROVENANCE-UNRESOLVED` only where neither authority can be identified; separately record any authorized research that influenced a design choice and its applicability rationale.
4. Exclude website, UI, publishing, and business-specific tech-site behavior from HPCC functional scope. Do not treat tech-site behavior as evidence of Stratagem parity or HPCC completion.
5. Review each pilot component independently before reuse or modification. Preserve the original and record a verified recovery path before an authorized change.
6. Resume work traceable to the owner-ratified HPCC principles/directive or actual Stratagem Trader functional behavior, using authorized research only as a bounded design reference. Keep live trading, production deployment/cutover, GitHub Actions, service interruption, source modification, and other separately gated actions out of scope.

## Verification limits

This is a document and repository-text audit, not proof that all historical influence has been discovered. It did not inspect the unauthorized project, execute source or pilot code, run tests, verify integrations, or establish behavioral equivalence. No tests were run. Completion is limited to recording the explicit contamination and setting a conservative disposition for uncertain indirect influence; the row-level provenance ledger and component-level review remain outstanding.