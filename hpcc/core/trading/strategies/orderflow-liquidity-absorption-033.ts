import { averageTrueRange, type IndicatorBar } from '../indicators.ts';

export interface LiquidityAbsorptionInput {
  instrument: string;
  timeframe: string;
  bars: readonly IndicatorBar[];
  quote: { last?: number | null; ask?: number | null; bid?: number | null };
  orderFlow: { tradedVolume?: number | null; avgVolume?: number | null; priceChangePct?: number | null };
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'orderflow_liquidity_absorption';
  reason: 'invalid_inputs' | 'no_absorption_signature';
  instrument: string;
  timeframe: string;
};

export type LiquidityAbsorptionResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'orderflow_liquidity_absorption';
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  atr14: number;
  strength: 0.52;
  expectedHoldingPeriod: '5m-2h';
  evidence: { tradedVolume: number; avgVolume: number; priceChangePct: number; heuristic: true };
};

function decline(input: LiquidityAbsorptionInput, reason: Decline['reason'], status: Decline['status'] = 'NO_SIGNAL'): Decline {
  return { status, strategyId: 'orderflow_liquidity_absorption', reason, instrument: input.instrument, timeframe: input.timeframe };
}

/** Source-grounded STRATEGY-033 proposal detector; never places orders. */
export function detectLiquidityAbsorption(input: LiquidityAbsorptionInput): LiquidityAbsorptionResult {
  const traded = input.orderFlow.tradedVolume;
  const priceChangePct = input.orderFlow.priceChangePct;
  const avgVolume = input.orderFlow.avgVolume ?? traded;
  const atr14 = averageTrueRange(input.bars, 14);
  const last = input.quote.last;
  if (![traded, priceChangePct, avgVolume, atr14, last].every(Number.isFinite) || avgVolume! <= 0) {
    return decline(input, 'invalid_inputs', 'INSUFFICIENT_DATA');
  }
  if (!(traded! > avgVolume! * 1.5 && Math.abs(priceChangePct!) < 0.0015)) {
    return decline(input, 'no_absorption_signature');
  }
  const direction = priceChangePct! >= 0 ? 'SHORT' : 'LONG';
  const quoted = direction === 'LONG' ? input.quote.ask : input.quote.bid;
  const entry = Number.isFinite(quoted) ? quoted! : last!;
  return {
    status: 'SIGNAL', strategyId: 'orderflow_liquidity_absorption', direction, entry,
    stop: direction === 'LONG' ? entry - atr14! * 0.6 : entry + atr14! * 0.6,
    target: direction === 'LONG' ? entry + atr14! * 0.9 : entry - atr14! * 0.9,
    atr14: atr14!, strength: 0.52, expectedHoldingPeriod: '5m-2h',
    evidence: { tradedVolume: traded!, avgVolume: avgVolume!, priceChangePct: priceChangePct!, heuristic: true },
  };
}
