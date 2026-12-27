export interface StrategyBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface StrategyQuote {
  bid?: number;
  ask?: number;
  mid?: number;
  observedAt?: number;
  maxAge?: number;
}

export interface SwingRelativeStrengthRotationInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
  benchmarkBars?: readonly StrategyBar[];
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type SwingRelativeStrengthRotationResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: number;
  expectedHoldingPeriod: '3-15d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'swing_relative_strength_rotation' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-099.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<SwingRelativeStrengthRotationInput> | null | undefined,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline {
  return {
    status,
    strategyId: ID,
    strategyVersion: '1.0.0',
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
    ...(missingData && missingData.length ? { missingData } : {}),
    ...(evidence ? { evidence } : {}),
  };
}

function validateBars(bars: readonly StrategyBar[]): boolean {
  return bars.every((bar) => {
    if (!bar || typeof bar !== 'object') return false;
    if (!positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low) return false;
    if (bar.timestamp !== undefined && !finite(bar.timestamp)) return false;
    if (bar.volume !== undefined && (!finite(bar.volume) || bar.volume < 0)) return false;
    if (bar.open !== undefined && !positive(bar.open)) return false;
    return true;
  });
}

function validateQuote(quote: StrategyQuote | undefined, now: number): { reason: string; missing: readonly string[] } | null {
  if (quote === undefined || quote === null) return null;
  if (typeof quote !== 'object') return { reason: 'malformed_quote', missing: ['quote'] };
  for (const field of ['bid', 'ask', 'mid'] as const) {
    const value = quote[field];
    if (value !== undefined && !positive(value)) return { reason: 'malformed_quote', missing: ['quote'] };
  }
  if (quote.bid !== undefined && quote.ask !== undefined && quote.ask < quote.bid) return { reason: 'malformed_quote', missing: ['quote'] };
  const hasObserved = quote.observedAt !== undefined;
  const hasMaxAge = quote.maxAge !== undefined;
  if (hasObserved || hasMaxAge) {
    if (!hasObserved || !hasMaxAge || !finite(quote.observedAt) || !finite(quote.maxAge) || quote.maxAge < 0 || !finite(now)) {
      return { reason: 'malformed_quote', missing: ['quote'] };
    }
    if (now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
      return { reason: 'stale_quote', missing: ['quote'] };
    }
  }
  return null;
}

function resolveSide(direction: 'LONG' | 'SHORT', quote: StrategyQuote | undefined, fallback: number): number {
  if (quote) {
    const side = direction === 'LONG' ? quote.ask : quote.bid;
    if (positive(side)) return side;
    if (positive(quote.mid)) return quote.mid;
    if (positive(quote.bid) && positive(quote.ask) && quote.ask >= quote.bid) return (quote.bid + quote.ask) / 2;
  }
  return fallback;
}

function simpleAtr(bars: readonly StrategyBar[], period = 14): number | null {
  if (bars.length < period + 1) return null;
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index];
    const previousClose = bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)));
  }
  const window = ranges.slice(-period);
  if (window.length !== period) return null;
  const value = window.reduce((sum, range) => sum + range, 0) / period;
  return positive(value) ? value : null;
}

/** Source-ported, signal-only STRATEGY-099 relative-strength rotation swing detector. Never places orders. */
export function detectSwingRelativeStrengthRotation(input: SwingRelativeStrengthRotationInput, now = Date.now()): SwingRelativeStrengthRotationResult {
  if (!input || typeof input !== 'object') return decline(undefined, 'INSUFFICIENT_DATA', 'missing_input', ['input']);
  if (typeof input.instrument !== 'string' || !input.instrument.trim() || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_identity', ['instrument', 'timeframe']);
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  if (input.bars.length < REQUIRED_BARS) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  if (!validateBars(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const quoteError = validateQuote(input.quote, now);
  if (quoteError) return decline(input, 'INSUFFICIENT_DATA', quoteError.reason, quoteError.missing);

  const bars = input.bars;
  const closes = bars.map((bar) => bar.close);
  const last = closes.at(-1)!;
  const atr = simpleAtr(bars, 14);
  if (atr === null) return decline(input, 'INSUFFICIENT_DATA', 'missing_features', ['bars']);
  if (!Array.isArray(input.benchmarkBars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_benchmark', ['benchmarkBars']);
  }
  if (!validateBars(input.benchmarkBars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['benchmarkBars']);
  }
  if (input.benchmarkBars.length < 20) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_benchmark', ['benchmarkBars']);
  }
  const benchmarkCloses = input.benchmarkBars.map((bar) => bar.close);
  const changeRate = (values: readonly number[], lookback: number): number | null => {
    if (values.length <= lookback) return null;
    const previous = values[values.length - 1 - lookback];
    const current = values[values.length - 1];
    return positive(previous) ? current / previous - 1 : null;
  };
  const relativeStock = changeRate(closes, 20);
  const relativeBenchmark = changeRate(benchmarkCloses, 20);
  if (relativeStock === null || relativeBenchmark === null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_roc', ['benchmarkBars']);
  }
  const difference = relativeStock - relativeBenchmark;
  if (Math.abs(difference) < 0.01) {
    return decline(input, 'NO_SIGNAL', 'insufficient_relative_strength', undefined, {
      source: SOURCE,
      rs: relativeStock,
      rb: relativeBenchmark,
      diff: difference,
      atr14: atr,
    });
  }
  const direction: 'LONG' | 'SHORT' = difference > 0 ? 'LONG' : 'SHORT';
  const entry = resolveSide(direction, input.quote, last);
  const stop = direction === 'LONG' ? entry - atr * 1.2 : entry + atr * 1.2;
  const target = direction === 'LONG' ? entry + atr * 2.2 : entry - atr * 2.2;
  return {
    status: 'SIGNAL',
    strategyId: ID,
    strategyVersion: '1.0.0',
    instrument: input.instrument,
    timeframe: input.timeframe,
    direction,
    entry,
    stop,
    target,
    strength: Math.min(1, Math.abs(difference) * 10),
    expectedHoldingPeriod: '3-15d',
    evidence: { source: SOURCE, rs: relativeStock, rb: relativeBenchmark, diff: difference, atr14: atr },
  };
}
