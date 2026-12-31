import { averageTrueRange, type IndicatorBar } from '../indicators.ts';

export interface OrderFlowDivergenceInput {
  instrument: string;
  timeframe: string;
  bars: readonly IndicatorBar[];
  deltaSeries: readonly number[];
  quote: { ask?: number | null; bid?: number | null };
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'orderflow_divergence';
  reason: 'missing_order_flow_or_bars' | 'insufficient_series' | 'no_divergence';
  instrument: string;
  timeframe: string;
};

export type OrderFlowDivergenceResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'orderflow_divergence';
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  atr14: number;
  strength: 0.56;
  expectedHoldingPeriod: '15m-4h';
  evidence: { pxUp: boolean; pxDown: boolean; deltaUp: boolean; deltaDown: boolean };
};

const ID = 'orderflow_divergence' as const;
const decline = (input: OrderFlowDivergenceInput, status: Decline['status'], reason: Decline['reason']): Decline => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Implements STRATEGY-031's five-observation price/order-flow divergence rule; proposal only. */
export function detectOrderFlowDivergence(input: OrderFlowDivergenceInput): OrderFlowDivergenceResult {
  if (input.deltaSeries.length === 0 || input.bars.length === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_order_flow_or_bars');
  }
  const deltas = input.deltaSeries;
  const closes = input.bars.map((bar) => bar.close).filter(Number.isFinite);
  if (deltas.length < 5 || closes.length < 5) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_series');
  const pxUp = closes.at(-1)! > closes.at(-5)!;
  const pxDown = closes.at(-1)! < closes.at(-5)!;
  const deltaUp = deltas.at(-1)! > deltas.at(-5)!;
  const deltaDown = deltas.at(-1)! < deltas.at(-5)!;
  const bullDiv = pxDown && deltaUp;
  const bearDiv = pxUp && deltaDown;
  if (!bullDiv && !bearDiv) return decline(input, 'NO_SIGNAL', 'no_divergence');
  const direction = bullDiv ? 'LONG' : 'SHORT';
  const atr14 = averageTrueRange(input.bars, 14);
  const last = closes.at(-1)!;
  const entry = direction === 'LONG' ? input.quote.ask ?? last : input.quote.bid ?? last;
  const volatility = atr14 ?? Number.NaN;
  return {
    status: 'SIGNAL', strategyId: ID, direction, entry,
    stop: direction === 'LONG' ? entry - volatility * 0.7 : entry + volatility * 0.7,
    target: direction === 'LONG' ? entry + volatility : entry - volatility,
    atr14: volatility, strength: 0.56, expectedHoldingPeriod: '15m-4h',
    evidence: { pxUp, pxDown, deltaUp, deltaDown },
  };
}
