import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface BollingerBandReversionInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_bbands'; reason: string; instrument: string; timeframe: string };
export type BollingerBandReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_bbands'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.52;
  expectedHoldingPeriod: '1-5d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-070.md'; close: number; upper: number; lower: number; mid: number; atr14: number };
};
const ID = 'strat_mr_bbands' as const;
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;
const decline = (input: BollingerBandReversionInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** Source-grounded STRATEGY-070 Bollinger Band mean-reversion detector; signals only. */
export function detectBollingerBandReversion(input: BollingerBandReversionInput, now = Date.now()): BollingerBandReversionResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 50) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid || input.bars.some((b) => !Number.isFinite(b.timestamp) || !positive(b.high) || !positive(b.low) || !positive(b.close) || b.high < b.low || !Number.isFinite(b.volume) || b.volume < 0)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const window = closes.slice(-20);
  const mid = window.reduce((sum, close) => sum + close, 0) / 20;
  const deviation = Math.sqrt(window.reduce((sum, close) => sum + (close - mid) ** 2, 0) / 20);
  const upper = mid + 2 * deviation;
  const lower = mid - 2 * deviation;
  const close = closes.at(-1)!;
  const ranges: number[] = [];
  for (let i = 1; i < input.bars.length; i += 1) {
    const bar = input.bars[i];
    const previousClose = input.bars[i - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)));
  }
  const atr14 = ranges.slice(-14).reduce((sum, range) => sum + range, 0) / 14;
  if (!positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  let direction: 'LONG' | 'SHORT' | null = null;
  if (close <= lower) direction = 'LONG';
  if (close >= upper) direction = 'SHORT';
  if (!direction) return decline(input, 'NO_SIGNAL', 'not_extended');
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const rawTarget = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  const target = direction === 'LONG' ? Math.min(mid, rawTarget) : Math.max(mid, rawTarget);
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.52, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-070.md', close, upper, lower, mid, atr14 } };
}
