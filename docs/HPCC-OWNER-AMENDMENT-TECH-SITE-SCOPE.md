# Owner Amendment — Clarification of Tech-Site Research Scope

Status: owner-issued clarification, received in this conversation. This record preserves the owner's amendment for HPCC provenance and scope review.

The owner clarifies that inspection of `tech-site` was authorized for the limited purpose of studying its agent-management architecture and demonstrated operational efficiencies. Authorized research topics were:

- Agent orchestration and coordination.
- Pipeline dispatch and execution.
- Context and token-consumption optimization.
- Memory management and retrieval.
- Task segmentation and handoffs.
- Telemetry and resource accounting.
- Architectural mechanisms contributing to efficient agent operation.

The authorization was to learn how tech-site manages agents, not what tech-site does as an application. Website functionality, user interfaces, publishing operations, and business-specific requirements are not HPCC requirements.

Authority boundaries clarified by this amendment:

- Stratagem Trader is the source of existing functional requirements.
- Tech-site is a reference for proven agent-management and optimization techniques, limited to the topics above.
- HPCC is governed by the owner's ratified synthesis of SHCA and PCC principles.
- D-13 and D-14 remain rejected and out of scope.

Preserve legitimate agent-management and optimization findings from the authorized research. Exclude unrelated application functionality from the HPCC implementation baseline. This amendment supersedes the prior assertion that all tech-site inspection was unauthorized.

## Effect on existing HPCC records

`docs/ST-ENG-HPCC-001-ARCHITECTURAL-ASSESSMENT.md` remains preserved as historical evidence. Its relevant agent-management findings are not invalid solely because they came from tech-site. They remain research inputs and proposals, not automatic requirements or acceptance evidence. The application-specific purpose and functionality must not be transferred into HPCC.

`docs/HPCC-SOURCE-BOUNDARY-CORRECTION.md` and the first draft of `docs/HPCC-UNAUTHORIZED-SOURCE-IMPACT-AUDIT.md` contain an overbroad characterization of the research as unauthorized. This amendment supersedes that characterization. The additive `docs/HPCC-UNAUTHORIZED-SOURCE-IMPACT-AUDIT.md` has been amended to record this clarification and is renamed in content as a research-scope/provenance audit; the historical correction record itself is preserved unchanged.

Any candidate requirement or implementation choice derived from research must still be independently reconciled to HPCC's ratified principles, Stratagem Trader's functional requirements, and the actual authorized directive. Research does not confer product scope, implementation authority, or operational authorization by itself.