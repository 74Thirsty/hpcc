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

export interface TrendSupertrendInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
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

export type TrendSupertrendResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.52;
  expectedHoldingPeriod: '3-20d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'strat_trend_supertrend' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-091.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<TrendSupertrendInput> | null | undefined,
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

function resolveMid(quote: StrategyQuote | undefined, fallback: number): number {
  if (quote) {
    if (positive(quote.mid)) return quote.mid;
    if (positive(quote.bid) && positive(quote.ask) && quote.ask >= quote.bid) return (quote.bid + quote.ask) / 2;
  }
  return fallback;
}

function atrSeries(bars: readonly StrategyBar[], period: number): Array<number | null> {
  const ranges: Array<number | null> = [];
  for (let index = 0; index < bars.length; index += 1) {
    const high = bars[index].high;
    const low = bars[index].low;
    if (!finite(high) || !finite(low)) {
      ranges.push(null);
      continue;
    }
    const previousClose = index > 0 ? bars[index - 1].close : null;
    ranges.push(previousClose === null ? high - low : Math.max(high - low, Math.abs(high - previousClose), Math.abs(low - previousClose)));
  }
  const output: Array<number | null> = Array(bars.length).fill(null);
  let previous: number | null = null;
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index];
    if (range === null) continue;
    if (index < period - 1) continue;
    if (previous === null) {
      const seed = ranges.slice(0, period).filter((value): value is number => value !== null && Number.isFinite(value));
      if (seed.length === period) {
        previous = seed.reduce((sum, value) => sum + value, 0) / period;
        output[index] = previous;
      }
      continue;
    }
    previous = (previous * (period - 1) + range) / period;
    output[index] = previous;
  }
  return output;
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

/** Source-ported, signal-only STRATEGY-091 Supertrend detector. Never places orders. */
export function detectTrendSupertrend(input: TrendSupertrendInput, now = Date.now()): TrendSupertrendResult {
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
  const atr10 = atrSeries(bars, 10);
  const multiplier = 3;
  let upperBand: number | null = null;
  let lowerBand: number | null = null;
  let supertrend: number | null = null;
  let directionPrevious = 1;
  for (let index = 0; index < bars.length; index += 1) {
    const atr = atr10[index];
    if (atr === null || atr === undefined) continue;
    const midpoint = (bars[index].high + bars[index].low) / 2;
    const basicUpper = midpoint + multiplier * atr;
    const basicLower = midpoint - multiplier * atr;
    upperBand = upperBand === null
      ? basicUpper
      : (basicUpper < upperBand || closes[index - 1] > upperBand ? basicUpper : upperBand);
    lowerBand = lowerBand === null
      ? basicLower
      : (basicLower > lowerBand || closes[index - 1] < lowerBand ? basicLower : lowerBand);
    let direction = directionPrevious;
    if (supertrend === upperBand) {
      direction = closes[index] > upperBand ? 1 : -1;
    } else {
      direction = closes[index] < lowerBand ? -1 : 1;
    }
    directionPrevious = direction;
    supertrend = direction === 1 ? lowerBand : upperBand;
  }
  const close = closes.at(-1);
  if (close === undefined || supertrend === null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_supertrend', ['bars']);
  }
  const side: 'LONG' | 'SHORT' = directionPrevious === 1 ? 'LONG' : 'SHORT';
  const atr = simpleAtr(bars, 14);
  if (atr === null) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['bars']);
  const entry = resolveMid(input.quote, close);
  const stop = side === 'LONG' ? entry - atr * 1.3 : entry + atr * 1.3;
  const target = side === 'LONG' ? entry + atr * 2.5 : entry - atr * 2.5;
  return {
    status: 'SIGNAL',
    strategyId: ID,
    strategyVersion: '1.0.0',
    instrument: input.instrument,
    timeframe: input.timeframe,
    direction: side,
    entry,
    stop,
    target,
    strength: 0.52,
    expectedHoldingPeriod: '3-20d',
    evidence: { source: SOURCE, supertrend, direction: directionPrevious, atr14: atr },
  };
}
