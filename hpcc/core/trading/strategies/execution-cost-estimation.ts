export interface ExecutionCostInput {
  instrument: string;
  timeframe: string;
  bars: readonly { close: number }[];
  quoteQuality?: { spread?: number; mid?: number };
}

export type ExecutionCostResult =
  | { status: 'INSUFFICIENT_DATA'; strategyId: 'micro_execution_cost_estimation'; reason: 'missing_quote_cost_inputs'; instrument: string; timeframe: string }
  | { status: 'ESTIMATE'; strategyId: 'micro_execution_cost_estimation'; instrument: string; timeframe: string; spread: number; price: number; spreadBps: number | null; note: 'Estimator only; not a directional trading signal.' };

/** Source-grounded STRATEGY-014 spread-cost estimator; emits no directional signal. */
export function estimateExecutionCost(input: ExecutionCostInput): ExecutionCostResult {
  const spread = input.quoteQuality?.spread;
  const price = input.quoteQuality?.mid ?? input.bars.at(-1)?.close;
  if (typeof spread !== 'number' || !Number.isFinite(spread) || typeof price !== 'number' || !Number.isFinite(price)) {
    return { status: 'INSUFFICIENT_DATA', strategyId: 'micro_execution_cost_estimation', reason: 'missing_quote_cost_inputs', instrument: input.instrument, timeframe: input.timeframe };
  }
  return {
    status: 'ESTIMATE', strategyId: 'micro_execution_cost_estimation', instrument: input.instrument, timeframe: input.timeframe,
    spread, price, spreadBps: price > 0 ? (spread / price) * 10_000 : null,
    note: 'Estimator only; not a directional trading signal.',
  };
}
