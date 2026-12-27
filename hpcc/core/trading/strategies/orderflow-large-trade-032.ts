import { averageTrueRange, type IndicatorBar } from '../indicators.ts';

export interface LargeTradeClusterInput {
  instrument: string;
  timeframe: string;
  bars: readonly IndicatorBar[];
  quote: { last?: number | null; ask?: number | null; bid?: number | null };
  largeTrades: readonly { side?: string | null; size?: number | null }[];
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'orderflow_large_trade';
  reason: 'no_large_trades' | 'large_trade_sides_unknown';
  instrument: string;
  timeframe: string;
};

export type LargeTradeClusterResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'orderflow_large_trade';
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  atr14: number;
  strength: 0.5;
  expectedHoldingPeriod: '5m-2h';
  evidence: { buys: number; sells: number; count: number };
};

function decline(input: LargeTradeClusterInput, reason: Decline['reason'], status: Decline['status'] = 'NO_SIGNAL'): Decline {
  return { status, strategyId: 'orderflow_large_trade', reason, instrument: input.instrument, timeframe: input.timeframe };
}

/** STRATEGY-032 proposal detector; requires pre-classified large trades and never places orders. */
export function detectLargeTradeCluster(input: LargeTradeClusterInput): LargeTradeClusterResult {
  const atr14 = averageTrueRange(input.bars, 14);
  const last = input.quote.last;
  if (input.largeTrades.length === 0 || atr14 === null || !Number.isFinite(last)) {
    return decline(input, 'no_large_trades', 'INSUFFICIENT_DATA');
  }
  const buys = input.largeTrades
    .filter((trade) => String(trade.side ?? '').toLowerCase() === 'buy')
    .reduce((sum, trade) => sum + (Number.isFinite(trade.size) ? trade.size! : 0), 0);
  const sells = input.largeTrades
    .filter((trade) => String(trade.side ?? '').toLowerCase() === 'sell')
    .reduce((sum, trade) => sum + (Number.isFinite(trade.size) ? trade.size! : 0), 0);
  if (Math.max(buys, sells) === 0) return decline(input, 'large_trade_sides_unknown');
  const direction = buys > sells ? 'LONG' : 'SHORT';
  const quoted = direction === 'LONG' ? input.quote.ask : input.quote.bid;
  const entry = Number.isFinite(quoted) ? quoted! : last!;
  return {
    status: 'SIGNAL', strategyId: 'orderflow_large_trade', direction, entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.7 : entry + atr14 * 0.7,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    atr14, strength: 0.5, expectedHoldingPeriod: '5m-2h',
    evidence: { buys, sells, count: input.largeTrades.length },
  };
}
