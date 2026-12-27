import { averageTrueRange, type IndicatorBar } from '../indicators.ts';

export interface LiquiditySweepInput {
  instrument: string;
  timeframe: string;
  bars: readonly IndicatorBar[];
  quote: { last?: number | null; ask?: number | null; bid?: number | null };
  sweep: { direction?: string | null } | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'orderflow_liquidity_sweep';
  reason: 'missing_order_flow_data' | 'invalid_sweep_data';
  instrument: string;
  timeframe: string;
};

export type LiquiditySweepResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'orderflow_liquidity_sweep';
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  atr14: number;
  strength: 0.55;
  expectedHoldingPeriod: '5m-2h';
  evidence: { sweep: { direction?: string | null } };
};

/** STRATEGY-034 proposal detector; sweep is supplied data, not inferred here. */
export function detectLiquiditySweep(input: LiquiditySweepInput): LiquiditySweepResult {
  if (input.sweep == null) return {
    status: 'INSUFFICIENT_DATA', strategyId: 'orderflow_liquidity_sweep',
    reason: 'missing_order_flow_data', instrument: input.instrument, timeframe: input.timeframe,
  };
  const atr14 = averageTrueRange(input.bars, 14);
  const last = input.quote.last;
  if (atr14 === null || !Number.isFinite(last) || input.sweep.direction == null) return {
    status: 'NO_SIGNAL', strategyId: 'orderflow_liquidity_sweep',
    reason: 'invalid_sweep_data', instrument: input.instrument, timeframe: input.timeframe,
  };
  const direction = input.sweep.direction.toUpperCase() === 'UP' ? 'SHORT' : 'LONG';
  const quoted = direction === 'LONG' ? input.quote.ask : input.quote.bid;
  const entry = Number.isFinite(quoted) ? quoted! : last!;
  return {
    status: 'SIGNAL', strategyId: 'orderflow_liquidity_sweep', direction, entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.6 : entry + atr14 * 0.6,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    atr14, strength: 0.55, expectedHoldingPeriod: '5m-2h', evidence: { sweep: input.sweep },
  };
}
