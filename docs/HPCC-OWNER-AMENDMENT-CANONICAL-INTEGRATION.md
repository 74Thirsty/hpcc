# Owner Amendment — Canonical HPCC Integration of Prototype Components

Status: owner-issued amendment received 2026-12-26. This directive supersedes any prior description of `pilot/` as a separate implementation to be continued or maintained.

The owner rejects continued treatment of the pilot as a separate implementation. Integrate useful components into their proper locations within the canonical HPCC architecture, refactor where necessary, and preserve the original prototype for traceability.

Binding constraints:

- No parallel development trees.
- No competing implementations.
- No separate pilot architecture.
- No duplicate registries or runtime systems.
- No unauthorized deletion of original artifacts.
- All subsequent engineering work targets the canonical HPCC framework.

## Engineering interpretation

`/root/home/Apps/hpcc/hpcc/` is the sole active implementation tree. Existing `pilot/` source and tests remain preserved in place as an immutable prototype/evidence snapshot; they are not an active package, build target, runtime, architecture, or future development destination. Canonical modules may incorporate a useful behavior through a deliberate refactor or port, with the original prototype retained for traceability. Do not add new pilot files, maintain new pilot-only features, or ship duplicate implementations. Canonical registries and runtime contracts are owned by `core/` and the approved adapter boundaries, not by `pilot/`.

A prototype behavior is not promoted merely because a test passes. Before integrating it, map it to an owner-approved requirement or exact Stratagem behavior, record the component disposition and adaptation rationale, then add canonical tests and implementation in the proper HPCC module. Preserve the original test result as historical pilot evidence; do not count it as canonical integration or acceptance evidence.

This amendment does not authorize live trading, production deployment/cutover, GitHub Actions, real secret access, source repository modification, or service interruption. It authorizes routine canonical implementation and local non-production verification within the ratified HPCC scope.
