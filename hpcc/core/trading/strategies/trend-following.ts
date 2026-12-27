import { averageTrueRange, simpleMovingAverage } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface TrendFollowingInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type TrendFollowingResult =
  | { status: DeclineStatus; strategyId: 'adv_trend_following'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_trend_following'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: 0.6; qualified: boolean; expectedHoldingPeriod: '5-30d'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-009.md'; close: number; sma20: number; sma50: number; sma100: number; atr14: number };
    };

const ID = 'adv_trend_following' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: TrendFollowingInput, status: DeclineStatus, reason: string): TrendFollowingResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Source-defined STRATEGY-009 composite close/SMA20/SMA50/SMA100 alignment. */
export function detectTrendFollowing(input: TrendFollowingInput, now = Date.now()): TrendFollowingResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid trend-following input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 80) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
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
  const closes = input.bars.map((bar) => bar.close);
  const close = closes.at(-1)!;
  const sma20 = simpleMovingAverage(closes, 20).at(-1);
  const sma50 = simpleMovingAverage(closes, 50).at(-1);
  const sma100 = simpleMovingAverage(closes, 100).at(-1);
  if (sma20 == null || sma50 == null || sma100 == null) return decline(input, 'INSUFFICIENT_DATA', 'missing_smas');
  const direction = close > sma20 && sma20 > sma50 && sma50 > sma100
    ? 'LONG'
    : close < sma20 && sma20 < sma50 && sma50 < sma100 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_trend_alignment');
  const entry = (quote.bid + quote.ask) / 2 || close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr14 * 1.5 : entry + atr14 * 1.5;
  const target = direction === 'LONG' ? entry + atr14 * 3 : entry - atr14 * 3;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.6,
    qualified: target !== entry, expectedHoldingPeriod: '5-30d', assetApplicability: 'UNVERIFIED',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-009.md', close, sma20, sma50, sma100, atr14 },
  };
}
