import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface QuantPairsTradingInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  pairBars?: readonly MarketBar[];
  pairCloses?: readonly number[];
  quote: Quote;
}
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type QuantPairsTradingResult =
  | { status: DeclineStatus; strategyId: 'quant_pairs_trading'; reason: string; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'quant_pairs_trading'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
      direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.45; expectedHoldingPeriod: '1-10d';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-044.md'; zscore: number } };

const ID = 'quant_pairs_trading' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: QuantPairsTradingInput, status: DeclineStatus, reason: string): QuantPairsTradingResult => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

function latestZScore(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  if (window.some((value) => !Number.isFinite(value))) return null;
  const mean = window.reduce((sum, value) => sum + value, 0) / period;
  const deviation = Math.sqrt(window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period);
  return deviation > 0 ? (window.at(-1)! - mean) / deviation : 0;
}

/** Port of STRATEGY-044's raw paired-price spread zScore(30) detector. */
export function detectQuantPairsTrading(input: QuantPairsTradingInput, now = Date.now()): QuantPairsTradingResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() || typeof input.timeframe !== 'string' ||
      !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid pairs-trading input');
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  const pair = input.pairBars ?? input.pairCloses;
  if (!pair) return decline(input, 'INSUFFICIENT_DATA', 'missing_pair_series');
  const primary = input.bars.map((bar) => bar.close);
  const paired = Array.isArray(pair) && pair.length > 0 && typeof pair[0] === 'number'
    ? pair as readonly number[]
    : (pair as readonly MarketBar[]).map((bar) => bar.close);
  const length = Math.min(primary.length, paired.length);
  if (length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const bars = input.bars.slice(-length);
  const p = paired.slice(-length);
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) || input.quote.maxAge < 0 ||
      now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (bars.some((bar, index) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) ||
      !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low || (index > 0 && bar.timestamp <= bars[index - 1].timestamp)) ||
      p.some((value) => !positive(value)) || !positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const spread = bars.map((bar, index) => bar.close - p[index]);
  const zscore = latestZScore(spread, 30);
  if (zscore === null) return decline(input, 'NO_SIGNAL', 'missing_spread_zscore');
  const direction = zscore <= -2 ? 'LONG' : zscore >= 2 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'pairs_neutral');
  const entry = (input.quote.bid + input.quote.ask) / 2;
  const atrBars = bars.map((bar) => ({ ...bar, timestamp: bar.timestamp }));
  const atr14 = averageTrueRange(atrBars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop: direction === 'LONG' ? entry - atr14 : entry + atr14,
    target: direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5,
    strength: 0.45, expectedHoldingPeriod: '1-10d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-044.md', zscore } };
}
