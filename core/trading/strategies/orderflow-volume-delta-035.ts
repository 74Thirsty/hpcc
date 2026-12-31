import { averageTrueRange, type IndicatorBar } from '../indicators.ts';

export interface VolumeDeltaInput {
  instrument: string;
  timeframe: string;
  bars: readonly IndicatorBar[];
  orderFlow: { buyVolume?: number | null; sellVolume?: number | null } | null;
  quote: { last?: number | null; price?: number | null; ask?: number | null; bid?: number | null };
  quoteQuality?: { last?: number | null; ask?: number | null; bid?: number | null };
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'orderflow_volume_delta';
  reason: 'invalid_order_flow_inputs' | 'delta_not_material';
  instrument: string;
  timeframe: string;
};

export type VolumeDeltaResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'orderflow_volume_delta';
  direction: 'LONG' | 'SHORT';
  strength: number;
  entry: number;
  stop: number;
  target: number;
  atr14: number;
  expectedHoldingPeriod: '5m-2h';
  evidence: { buyVolume: number; sellVolume: number; delta: number; total: number };
};

/** STRATEGY-035 source-grounded proposal detector; no order execution. */
export function detectVolumeDelta(input: VolumeDeltaInput): VolumeDeltaResult {
  const buy = input.orderFlow?.buyVolume;
  const sell = input.orderFlow?.sellVolume;
  const atr14 = averageTrueRange(input.bars, 14);
  const last = input.quote.last ?? input.quote.price ?? input.quoteQuality?.last;
  if (!Number.isFinite(buy) || !Number.isFinite(sell) || !Number.isFinite(last) || atr14 === null || buy! + sell! <= 0) {
    return { status: 'NO_SIGNAL', strategyId: 'orderflow_volume_delta', reason: 'invalid_order_flow_inputs', instrument: input.instrument, timeframe: input.timeframe };
  }
  const total = buy! + sell!;
  const delta = (buy! - sell!) / total;
  if (Math.abs(delta) < 0.15) {
    return { status: 'NO_SIGNAL', strategyId: 'orderflow_volume_delta', reason: 'delta_not_material', instrument: input.instrument, timeframe: input.timeframe };
  }
  const direction = delta > 0 ? 'LONG' : 'SHORT';
  const quoted = direction === 'LONG' ? input.quoteQuality?.ask ?? input.quote.ask : input.quoteQuality?.bid ?? input.quote.bid;
  const entry = Number.isFinite(quoted) ? quoted! : last!;
  return {
    status: 'SIGNAL', strategyId: 'orderflow_volume_delta', direction, strength: Math.min(1, Math.abs(delta)), entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.7 : entry + atr14 * 0.7,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    atr14, expectedHoldingPeriod: '5m-2h', evidence: { buyVolume: buy!, sellVolume: sell!, delta, total },
  };
}
