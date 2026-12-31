/**
 * ASSE service composition boundary.
 *
 * The canonical runtime consumes this single port surface. Concrete trading
 * implementations remain replaceable behind the boundary and are not imported
 * piecemeal by the HPCC runtime.
 */
export * from '../trading/strategy-performance.ts';
export * from '../trading/strategy-statistics.ts';
export * from '../trading/opportunity-ranking.ts';
export * from '../trading/market-regime.ts';
export * from '../trading/surveillance.ts';
export * from '../trading/temporal-cep.ts';
export * from '../trading/surveillance-cadence.ts';
export * from '../trading/alert-qualification.ts';
export * from '../trading/surveillance-journal.ts';
export * from '../trading/alert-lifecycle.ts';
export * from '../trading/surveillance-feature-graph.ts';
export * from '../trading/feature-graph.ts';
export * from '../trading/position-lifecycle.ts';
export * from '../trading/fee-schedule.ts';
export * from '../trading/order-lifecycle.ts';
