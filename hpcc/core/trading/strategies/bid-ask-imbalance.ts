import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface L2Quote {
  bid: number; ask: number; observedAt: number; maxAge: number;
  bidSize?: number; askSize?: number; bid_size?: number; ask_size?: number;
}
export interface BidAskImbalanceInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: L2Quote }
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type BidAskImbalanceResult =
  | { status: DeclineStatus; strategyId: 'micro_bid_ask_imbalance'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'micro_bid_ask_imbalance'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: number; qualified: boolean; expectedHoldingPeriod: '1m-30m'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-012.md'; imbalance: number; bidSize: number; askSize: number; close: number; atr14: number };
    };

const ID = 'micro_bid_ask_imbalance' as const;
const ALLOWED_TIMEFRAMES = new Set(['1m', '5m', '15m', '1h']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: BidAskImbalanceInput, status: DeclineStatus, reason: string): BidAskImbalanceResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Source-defined L2 size imbalance detector; missing depth never falls back to price-only inference. */
export function detectBidAskImbalance(input: BidAskImbalanceInput, now = Date.now()): BidAskImbalanceResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid bid/ask imbalance input');
  }
  if (!ALLOWED_TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 20) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const bidSize = quote.bid_size ?? quote.bidSize;
  const askSize = quote.ask_size ?? quote.askSize;
  const close = input.bars.at(-1)!.close;
  if (bidSize === undefined || askSize === undefined || !Number.isFinite(bidSize) || !Number.isFinite(askSize) || bidSize < 0 || askSize < 0 || bidSize + askSize === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'order_book_bid_ask_size');
  }
  const imbalance = (bidSize - askSize) / (bidSize + askSize);
  const direction = imbalance > 0.15 ? 'LONG' : imbalance < -0.15 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_bid_ask_imbalance');
  const entry = (quote.bid + quote.ask) / 2 || close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr14 * 0.6 : entry + atr14 * 0.6;
  const target = direction === 'LONG' ? entry + atr14 : entry - atr14;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: Math.min(0.7, 0.4 + Math.abs(imbalance)),
    qualified: target !== entry, expectedHoldingPeriod: '1m-30m', assetApplicability: 'UNVERIFIED',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-012.md', imbalance, bidSize, askSize, close, atr14 },
  };
}
