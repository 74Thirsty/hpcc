import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface StatisticalSpreadReversionInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'strat_mr_stat_spread'; reason: string; instrument: string; timeframe: string };
export type StatisticalSpreadReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_stat_spread'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.44; expectedHoldingPeriod: '1-5d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-076.md'; zscore: number; atr14: number };
};
const ID = 'strat_mr_stat_spread' as const;
const decline = (input: StatisticalSpreadReversionInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const positive = (n: number): boolean => Number.isFinite(n) && n > 0;
function rollingRegressionResiduals(values: readonly number[], period: number): Array<number | null> {
  return values.map((value, index) => {
    if (index < period - 1) return null;
    const window = values.slice(index - period + 1, index + 1);
    if (window.some((item) => !Number.isFinite(item))) return null;
    const meanY = window.reduce((sum, item) => sum + item, 0) / period;
    const meanX = (period - 1) / 2;
    let numerator = 0; let denominator = 0;
    for (let x = 0; x < period; x += 1) { numerator += (x - meanX) * (window[x] - meanY); denominator += (x - meanX) ** 2; }
    const slope = denominator ? numerator / denominator : 0;
    const predicted = meanY + slope * (period - 1 - meanX);
    return value - predicted;
  });
}
function lastZScore(values: readonly (number | null)[], period: number): number | null {
  const window = values.slice(-period);
  if (window.length !== period || window.some((value) => value == null || !Number.isFinite(value))) return null;
  const numbers = window as number[];
  const mean = numbers.reduce((sum, value) => sum + value, 0) / period;
  const deviation = Math.sqrt(numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period);
  return deviation > 0 ? (numbers.at(-1)! - mean) / deviation : 0;
}

/** Source-grounded STRATEGY-076: 40-bar regression residuals, 20-residual z-score, ±1.5 trigger. */
export function detectStatisticalSpreadReversion(input: StatisticalSpreadReversionInput, now = Date.now()): StatisticalSpreadReversionResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (input.bars.length < 80) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid || input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low || !Number.isFinite(bar.volume) || bar.volume < 0)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const zscore = lastZScore(rollingRegressionResiduals(closes, 40), 20);
  if (zscore == null) return decline(input, 'INSUFFICIENT_DATA', 'missing_zscore');
  const direction = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'stat_spread_neutral');
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 == null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const close = closes.at(-1)!;
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.44, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-076.md', zscore, atr14 } };
}
