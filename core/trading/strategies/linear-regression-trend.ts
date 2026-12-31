import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface LinearRegressionTrendInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type LinearRegressionTrendResult =
  | { status: DeclineStatus; strategyId: 'quant_linear_regression'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'quant_linear_regression'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: 0.43; evidence: { source: 'stratagem:agent/strategies/STRATEGY-041.md'; close: number; predicted: number; slope: number; dev: number; atr14: number };
    };

const ID = 'quant_linear_regression' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: LinearRegressionTrendInput, status: DeclineStatus, reason: string): LinearRegressionTrendResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

function regression(values: readonly number[], period: number): { slope: number; predicted: number } | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  if (window.some((value) => !Number.isFinite(value))) return null;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let x = 0; x < period; x += 1) {
    sumY += window[x];
    sumXY += x * window[x];
    sumXX += x * x;
  }
  const sumX = period * (period - 1) / 2;
  const denominator = period * sumXX - sumX * sumX;
  const slope = denominator === 0 ? 0 : (period * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / period;
  return { slope, predicted: slope * (period - 1) + intercept };
}

/** Source-grounded STRATEGY-041 signal detector; emits no order or execution approval. */
export function detectLinearRegressionTrend(input: LinearRegressionTrendInput, now = Date.now()): LinearRegressionTrendResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid strategy input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar, index) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low ||
        (index > 0 && bar.timestamp <= input.bars[index - 1].timestamp))) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const close = input.bars.at(-1)!.close;
  const value = regression(input.bars.map((bar) => bar.close), 30);
  if (!value || !Number.isFinite(close)) return decline(input, 'NO_SIGNAL', 'missing_linear_regression');
  const dev = (close - value.predicted) / (Math.abs(value.predicted) || 1);
  const direction = value.slope > 0 && dev < -0.01 ? 'LONG' : value.slope < 0 && dev > 0.01 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'linear_regression_neutral');
  const entry = (quote.bid + quote.ask) / 2 || close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.8 : entry - atr14 * 1.8;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.43,
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-041.md', close, predicted: value.predicted, slope: value.slope, dev, atr14 },
  };
}
