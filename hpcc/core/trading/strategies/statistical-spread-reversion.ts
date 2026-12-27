import { averageTrueRange } from '../indicators.ts';

export interface StatisticalSpreadReversionBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface StatisticalSpreadReversionQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface StatisticalSpreadReversionInput {
  instrument: string;
  timeframe: string;
  bars: readonly StatisticalSpreadReversionBar[];
  quote?: StatisticalSpreadReversionQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mr_stat_spread';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type StatisticalSpreadReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_stat_spread'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.44; expectedHoldingPeriod: '1-5d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-076.md'; zscore: number; atr14: number };
};

const ID = 'strat_mr_stat_spread' as const;
const VERSION = '1.0.0' as const;
const positive = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

function decline(
  input: StatisticalSpreadReversionInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline {
  const result: Decline = {
    status, strategyId: ID, strategyVersion: VERSION,
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
  };
  if (missingData) return { ...result, missingData };
  if (evidence) return { ...result, evidence };
  return result;
}

function rollingRegressionResiduals(values: readonly number[], period: number): Array<number | null> {
  return values.map((value, index) => {
    if (index < period - 1) return null;
    const window = values.slice(index - period + 1, index + 1);
    if (window.some((item) => !Number.isFinite(item))) return null;
    const meanY = window.reduce((sum, item) => sum + item, 0) / period;
    const meanX = (period - 1) / 2;
    let numerator = 0;
    let denominator = 0;
    for (let x = 0; x < period; x += 1) {
      numerator += (x - meanX) * (window[x]! - meanY);
      denominator += (x - meanX) ** 2;
    }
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

function validateBars(bars: readonly StatisticalSpreadReversionBar[]): boolean {
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    if (!bar || !Number.isFinite(bar.high) || !Number.isFinite(bar.low) || !Number.isFinite(bar.close) ||
        !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low) return false;
    if (bar.open !== undefined && (!Number.isFinite(bar.open) || !positive(bar.open))) return false;
    if (bar.volume !== undefined && (!Number.isFinite(bar.volume) || bar.volume < 0)) return false;
    if (bar.timestamp !== undefined && !Number.isFinite(bar.timestamp)) return false;
    if (index > 0 && bar.timestamp !== undefined && bars[index - 1]?.timestamp !== undefined &&
        bar.timestamp <= bars[index - 1]!.timestamp!) return false;
  }
  return true;
}

/** Source-grounded STRATEGY-076: 40-bar regression residuals, 20-residual z-score, ±1.5 trigger. */
export function detectStatisticalSpreadReversion(input: StatisticalSpreadReversionInput, now = Date.now()): StatisticalSpreadReversionResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) throw new Error('invalid strategy input');
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  if (input.bars.length < 80) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const quote = input.quote;
  if (!quote || typeof quote !== 'object') return decline(input, 'INSUFFICIENT_DATA', 'missing_quote', ['quote']);
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge! < 0 || now < quote.observedAt! || now - quote.observedAt! > quote.maxAge!) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
  }
  const hasBidAsk = quote.bid != null || quote.ask != null;
  let mid: number | null = null;
  if (hasBidAsk) {
    if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote.bid', 'quote.ask']);
    }
    mid = (quote.bid + quote.ask) / 2;
  } else if (positive(quote.mid)) {
    mid = quote.mid;
  } else {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote.mid']);
  }
  if (!validateBars(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const closes = input.bars.map((bar) => bar.close);
  const zscore = lastZScore(rollingRegressionResiduals(closes, 40), 20);
  if (zscore == null) return decline(input, 'INSUFFICIENT_DATA', 'missing_zscore', ['bars']);
  const direction = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'stat_spread_neutral', undefined, { source: 'stratagem:agent/strategies/STRATEGY-076.md', zscore });
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 == null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const close = closes.at(-1)!;
  const entry = mid || close;
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: VERSION, instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.44, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-076.md', zscore, atr14 } };
}
