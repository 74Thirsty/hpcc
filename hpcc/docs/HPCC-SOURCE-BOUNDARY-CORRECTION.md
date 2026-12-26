# HPCC Source-Boundary Correction and Provenance Record

Status: Active correction to the HPCC baseline. This record preserves the earlier assessment as evidence while withdrawing its unauthorized external-source analysis from current requirements and design authority.

## Authority

The authorized functional source is `/root/home/Apps/stratagem-trader`. The authorized HPCC destination repository is `/root/home/Apps/hpcc`, with the application project at `/root/home/Apps/hpcc/hpcc`. The owner-ratified HPCC architecture and directives are the only architectural authority for the current baseline. The source repository is read-only for this work: do not modify it, execute its production behavior, or treat its unrelated neighboring projects as requirements sources.

## Provenance finding

The earlier document `docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md` contains explicit analysis and recommendations derived from an unauthorized external codebase. The references are in that document at:

- Lines 13, 21 and 23: external project claims and scope statements.
- Lines 79–96: a dedicated workflow/context analysis, including claims about dispatch, execution, payload selection, telemetry and memory.
- Lines 113 and 148–152: recommendations attributed to the external project.

Those claims are not evidence about Stratagem Trader and are not authorized HPCC requirements. They must not be used as source-to-destination mapping, acceptance evidence, implementation rationale, or proof that a design pattern is mature or validated for HPCC. The assessment is retained unchanged as historical evidence; its external-source passages are superseded for current baseline purposes by this correction and by the owner-ratified `ARCHITECTURE.md` and `SPECIFICATION.md`.

The assessment also contains directory and roadmap material that was not derived from the authorized functional source. Those passages are not authoritative. Current HPCC scope is determined by the owner-ratified baseline and the Stratagem functional inventory, not by an earlier scaffold listing or optional components proposed in that assessment.

## Reconciliation of affected artifacts

A repository-wide search of the HPCC repository found explicit external-project references only in `docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md`. No explicit external-project reference was found in current `ARCHITECTURE.md`, `SPECIFICATION.md`, the source inventory, the traceability matrix, the strategy matrix, or the acceptance registry. This finding is a text-reference check, not proof that no analogous design idea was ever considered.

The current architecture’s organizational model, progressive context requirements, capability authority, provider-independent persistence, workflow lifecycle, runtime adapter boundary, and evidence requirements are grounded in the owner’s ratified HPCC directive. Functional parity requirements are grounded in the authorized Stratagem source inventory and the owner’s explicit 101-strategy requirement. Where an earlier assessment described a similar pattern, that description is not the governing provenance.

## Implementation and filesystem verification

- No file in `/root/home/Apps/stratagem-trader` was modified by this correction.
- The current HPCC application filesystem has no `hpcc/web/` application directory. Git reports six tracked, zero-byte application-scaffold paths as deleted: `hpcc/web/next.config.ts`, `hpcc/web/package.json`, `hpcc/web/src/app/control/page.tsx`, `hpcc/web/src/app/layout.tsx`, `hpcc/web/src/app/page.tsx`, and `hpcc/web/tsconfig.json`. They are not present in the current working tree and must not be restored or recreated.
- A separate position-shaped directory remains at `hpcc/organizations/stratagem/departments/engineering/web-engineer/` with three zero-byte files (`POSITION.yaml`, `SOUL.md`, `MANIFEST.yaml`). It is not a functioning application. An attempted removal was blocked by the protected-file approval gate for `SOUL.md`; no files in that directory were changed. This stub must not be represented as an implemented capability or as evidence of an application requirement.
- The current Stratagem Trader working-tree instructions explicitly characterize Stratagem as a reasoning agent rather than a broker frontend or dashboard (`agent/AGENTS.md` and `LIVE_STATE.md`). A bounded source search found those statements and incidental “frontend” terms in MCP tool descriptions; it did not establish any web application scaffold in the authorized source. No conclusion here is based on another repository.
- No unauthorized external project was accessed as part of this correction.
- This record does not authorize deployment, production cutover, live trading, GitHub Actions, or interruption of existing services.

## Required continuation rule

For every new or amended HPCC requirement, record the exact owner directive or Stratagem source path that authorizes it. Do not cite the superseded external-source passages. Preserve the source repository unchanged. Continue HPCC implementation only within the owner-ratified architecture and authorized local/non-production engineering scope. If a requirement cannot be traced to those authorities, leave it unresolved and escalate rather than inventing scope.
