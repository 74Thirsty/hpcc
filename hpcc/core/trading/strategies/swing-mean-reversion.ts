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

export interface SwingMeanReversionInput {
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

export type SwingMeanReversionResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.5;
  expectedHoldingPeriod: '2-10d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'swing_mean_reversion' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-097.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<SwingMeanReversionInput> | null | undefined,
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

function sma(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  if (window.some((value) => !Number.isFinite(value))) return null;
  return window.reduce((sum, value) => sum + value, 0) / period;
}

function relativeVolume(bars: readonly StrategyBar[], lookback = 20): number | null {
  if (bars.length < lookback + 1) return null;
  const prior = bars.slice(-(lookback + 1), -1).map((bar) => finite(bar.volume) ? bar.volume : 0);
  const average = prior.reduce((sum, value) => sum + value, 0) / lookback;
  const current = finite(bars.at(-1)?.volume) ? bars.at(-1)!.volume! : 0;
  return average > 0 ? current / average : null;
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

/** Source-ported, signal-only STRATEGY-097 SMA20 mean-reversion swing detector. Never places orders. */
export function detectSwingMeanReversion(input: SwingMeanReversionInput, now = Date.now()): SwingMeanReversionResult {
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
  const sma20 = sma(closes, 20);
  const atr = simpleAtr(bars, 14);
  const rvol = relativeVolume(bars, 20);
  if (sma20 === null || atr === null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_features', ['bars']);
  }
  const distance = (last - sma20) / sma20;
  if (Math.abs(distance) < 0.03) {
    return decline(input, 'NO_SIGNAL', 'insufficient_extension', undefined, {
      source: SOURCE,
      last,
      s20: sma20,
      dist: distance,
      atr14: atr,
      rvol,
    });
  }
  const direction: 'LONG' | 'SHORT' = distance < 0 ? 'LONG' : 'SHORT';
  const entry = resolveSide(direction, input.quote, last);
  const stop = direction === 'LONG' ? entry - atr * 1.5 : entry + atr * 1.5;
  const target = sma20;
  if ((direction === 'LONG' && target <= entry) || (direction === 'SHORT' && target >= entry)) {
    return decline(input, 'NO_SIGNAL', 'target_not_favorable', undefined, {
      source: SOURCE,
      last,
      s20: sma20,
      dist: distance,
      atr14: atr,
      rvol,
      entry,
      target,
    });
  }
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
    strength: 0.5,
    expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, last, s20: sma20, dist: distance, atr14: atr, rvol },
  };
}
