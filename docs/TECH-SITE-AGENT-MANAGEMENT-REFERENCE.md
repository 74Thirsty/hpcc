# Tech-Site Agent-Management Research Reference

Status: authorized architectural research reference only. This document does not define Stratagem Trader functionality, HPCC requirements, acceptance criteria, or implementation authorization. Stratagem Trader remains the source of functional coverage; HPCC's owner-ratified directives govern architecture and authority. The owner authorized research into agent orchestration, dispatch/execution, context/token optimization, memory/retrieval, task segmentation/handoffs, telemetry/resource accounting, and related operating-efficiency mechanisms. Website/UI, publishing operations, and business-specific behavior are out of scope.

## Evidence boundary

This reference preserves findings recorded in `docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md` (lines 79–96 and 113, 148–152). That historical assessment is not rewritten. No additional inspection of tech-site was performed while creating this reference. Reported mechanisms are treated as research observations from the earlier authorized inspection, not as independently reverified current behavior.

## Research observations and limits

| Mechanism | Earlier observed evidence | Bounded design relevance to HPCC | Limitation / required HPCC validation |
|---|---|---|---|
| Bounded step execution | Runner invocation handled one workflow step and returned. | Consider a bounded runner contract and separate durable assignment/job state from invocation. | Does not establish an HPCC execution requirement by itself; derive that requirement from owner directive. Validate authorization at every boundary. |
| Durable workflow state | Step lifecycle, attempts, errors, provider/model, timing and evidence were persisted; stale-running recovery/retry behavior was reported. | Candidate patterns for explicit states, recovery and evidence. | Do not copy application schemas or equate reported source implementation with HPCC durability. Test crash, race, idempotency and actual adapter behavior. |
| Idempotent dispatch | Existing active work was checked and database uniqueness was used for concurrent create races. | Candidate defense-in-depth pattern for duplicate dispatch. | HPCC's database semantics and transaction contract need independent design and verification. |
| Selective handoff/context | `requiredKeys` selected prior step outputs; a selected brief was used in a content workflow. | Candidate pattern for narrowing optional handoffs. | The earlier assessment reported that the complete job payload was still included. This is not proof of minimum-sufficient-context compilation or global token budgeting. |
| Telemetry/resource accounting | Correlation, lifecycle and usage metadata were present in telemetry design. | Candidate fields to consider in HPCC evidence contracts. | The earlier assessment reported the config snapshot as empty/default values. Do not claim complete configuration provenance from schema presence alone. |
| Domain-specific memory | Coverage memory checked prior content/research records to avoid duplicates. | Useful example of deterministic, domain-bounded retrieval. | It is not HPCC authority-aware memory and does not define Stratagem requirements. |

## Rules for using this reference

1. Use only as a design reference within the owner's authorized research topics.
2. Do not treat any row as an active requirement unless the requirement is separately traced to an explicit owner directive or Stratagem Trader behavior in `HPCC-REQUIREMENTS-REGISTRY.csv`.
3. Do not import website, frontend, editorial, publishing, content-pipeline, business or tenant-specific requirements into HPCC.
4. Do not copy implementation, identities, governance, secrets, domain data or application architecture wholesale.
5. Record any adoption as a separately justified HPCC design decision, with its exact owner/Stratagem authority, implementation and acceptance tests.
6. Treat reference-project behavior only as a candidate technique; HPCC implementation and integration evidence must come from HPCC itself.
