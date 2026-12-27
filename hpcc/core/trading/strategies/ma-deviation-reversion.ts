import { averageTrueRange, simpleMovingAverage } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface MaDeviationReversionInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_ma_deviation'; reason: string; instrument: string; timeframe: string };
export type MaDeviationReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_ma_deviation'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.48; expectedHoldingPeriod: '1-5d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-073.md'; deviation: number; ma: number; close: number; atr14: number };
};
const ID = 'strat_mr_ma_deviation' as const;
const decline = (input: MaDeviationReversionInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;

/** Source-grounded STRATEGY-073: SMA(20), ±2% deviation, ATR(14) 1x/1.5x levels. */
export function detectMaDeviationReversion(input: MaDeviationReversionInput, now = Date.now()): MaDeviationReversionResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 20) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid || input.bars.some((b) => !Number.isFinite(b.timestamp) || !positive(b.high) || !positive(b.low) || !positive(b.close) || b.high < b.low || !Number.isFinite(b.volume) || b.volume < 0)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const ma = simpleMovingAverage(closes, 20).at(-1);
  const close = closes.at(-1)!;
  if (ma == null || !positive(ma) || !positive(close)) return decline(input, 'INSUFFICIENT_DATA', 'missing_ma');
  const deviation = (close - ma) / ma;
  const direction = deviation <= -0.02 ? 'LONG' : deviation >= 0.02 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'ma_deviation_neutral');
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 == null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.48, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-073.md', deviation, ma, close, atr14 } };
}
