import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface MeanReversionModelInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type MeanReversionModelResult =
  | { status: DeclineStatus; strategyId: 'quant_mean_reversion_model'; reason: string; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'quant_mean_reversion_model'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
      direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.45; expectedHoldingPeriod: '1-5d';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-042.md'; zscore: number; atr14: number } };

const ID = 'quant_mean_reversion_model' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: MeanReversionModelInput, status: DeclineStatus, reason: string): MeanReversionModelResult => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

function latestZScore(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  if (window.some((value) => !Number.isFinite(value))) return null;
  const mean = window.reduce((sum, value) => sum + value, 0) / period;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  return deviation > 0 ? (window.at(-1)! - mean) / deviation : 0;
}

/** Source-port of STRATEGY-042's close zScore(20) thresholds and ATR stop/target. */
export function detectMeanReversionModel(input: MeanReversionModelInput, now = Date.now()): MeanReversionModelResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() || typeof input.timeframe !== 'string' ||
      !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid mean-reversion input');
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) || quote.maxAge < 0 ||
      now < quote.observedAt || now - quote.observedAt > quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid || input.bars.some((bar, index) =>
    !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) ||
    !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low ||
    (index > 0 && bar.timestamp <= input.bars[index - 1].timestamp))) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const zscore = latestZScore(closes, 20);
  if (zscore === null) return decline(input, 'NO_SIGNAL', 'missing_zscore');
  const direction = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'mean_reversion_neutral');
  const entry = (quote.bid + quote.ask) / 2 || closes.at(-1)!;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.45, expectedHoldingPeriod: '1-5d',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-042.md', zscore, atr14 } };
}
