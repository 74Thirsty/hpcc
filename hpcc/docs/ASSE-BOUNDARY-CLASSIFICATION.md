# ASSE boundary classification

This record classifies the shared trading modules before further extraction. The current implementation uses the interface-only port in `core/application/domain-ports.ts` and `StrategyDomainPort.runtimeServices` as the explicit registered composition seam. HPCC initialization without a registered/injected service bundle leaves ASSE services unavailable and fails closed on ASSE operations. This remains an intermediate boundary and does not yet close AC-ARCH-003 because the concrete implementations still reside under `core/trading/` behind the ASSE adapter bundle.

| Component | Responsibility | Classification | Required disposition |
|---|---|---|---|
| `surveillance.ts` | Stateful strategy-event routing and non-authorizing alerts | ASSE trading engine | Extract behind a registered ASSE service port |
| `surveillance-cadence.ts` | Strategy latency/cadence planning | ASSE trading engine | Extract behind a registered ASSE service port |
| `temporal-cep.ts` | Trading signal temporal sequence matching | ASSE trading engine | Extract behind a registered ASSE service port |
| `surveillance-feature-graph.ts`, `feature-graph.ts`, `indicators.ts` | Contract-derived market features and lineage | Reusable domain-integration mechanism with ASSE implementation | Keep HPCC contracts generic; move market-specific implementation behind ASSE |
| `alert-lifecycle.ts`, `alert-qualification.ts` | Strategy alert state and quantitative qualification | ASSE trading engine | Extract behind a registered ASSE service port |
| `strategy-performance.ts`, `strategy-statistics.ts`, `opportunity-ranking.ts` | Trading outcomes, posterior and opportunity ranking | ASSE trading engine | Extract behind a registered ASSE service port |
| `market-regime.ts`, `cost-model.ts`, `fee-schedule.ts` | Market regime and execution-cost analysis | ASSE trading engine | Extract behind a registered ASSE service port |
| `order-lifecycle.ts`, `position-lifecycle.ts`, `lifecycle.ts`, `replay.ts` | Account/order/position trading lifecycle | ASSE trading engine | Extract behind a registered ASSE service port; preserve persistence contracts |
| `surveillance-journal.ts` | Durable trading-event journal | Reusable persistence contract with ASSE records | Keep persistence abstraction in HPCC; keep trading record implementation in ASSE |

No module is being relocated merely because of its directory name. The classification is based on responsibility and dependency direction. The next extraction must replace the current re-export seam with an interface-only HPCC port and an ASSE implementation supplied during explicit composition.
