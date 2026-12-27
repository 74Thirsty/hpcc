import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface KeltnerReversionInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_keltner'; reason: string; instrument: string; timeframe: string };
export type KeltnerReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_keltner'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5;
  expectedHoldingPeriod: '1-5d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-072.md'; close: number; upper: number; lower: number; mid: number; atr14: number };
};
const ID = 'strat_mr_keltner' as const;
const decline = (input: KeltnerReversionInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;

/** Source-grounded STRATEGY-072 Keltner-channel mean-reversion detector. */
export function detectKeltnerReversion(input: KeltnerReversionInput, now = Date.now()): KeltnerReversionResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 50) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid || input.bars.some((b) => !Number.isFinite(b.timestamp) || !positive(b.high) || !positive(b.low) || !positive(b.close) || b.high < b.low || !Number.isFinite(b.volume) || b.volume < 0)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const middle: Array<number | null> = Array(closes.length).fill(null);
  const k = 2 / 21;
  let previous: number | null = null;
  for (let i = 0; i < closes.length; i += 1) {
    if (previous === null) {
      if (i === 19) { previous = closes.slice(0, 20).reduce((a, b) => a + b, 0) / 20; middle[i] = previous; }
    } else { previous = closes[i] * k + previous * (1 - k); middle[i] = previous; }
  }
  const mid = middle.at(-1);
  const atr10 = averageTrueRange(input.bars, 10);
  const atr14 = averageTrueRange(input.bars, 14);
  const close = closes.at(-1)!;
  if (mid == null || atr10 == null || atr14 == null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_keltner');
  const upper = mid + 2 * atr10;
  const lower = mid - 2 * atr10;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (close < lower) direction = 'LONG';
  if (close > upper) direction = 'SHORT';
  if (!direction) return decline(input, 'NO_SIGNAL', 'not_extended');
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const rawTarget = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  const target = direction === 'LONG' ? Math.min(mid, rawTarget) : Math.max(mid, rawTarget);
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.5, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-072.md', close, upper, lower, mid, atr14 } };
}
