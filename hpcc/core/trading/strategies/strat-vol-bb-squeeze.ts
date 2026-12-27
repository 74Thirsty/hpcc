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

export interface VolBbSqueezeInput {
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

export type VolBbSqueezeResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.54;
  expectedHoldingPeriod: '1-10d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'strat_vol_bb_squeeze' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-092.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<VolBbSqueezeInput> | null | undefined,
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

function bollingerBandwidth(values: readonly number[], period = 20, multiplier = 2): Array<number | null> {
  const bandwidth: Array<number | null> = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    const slice = values.slice(index - period + 1, index + 1);
    if (slice.length !== period || slice.some((value) => !Number.isFinite(value))) continue;
    const mean = slice.reduce((sum, value) => sum + value, 0) / period;
    if (mean === 0) continue;
    const variance = slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const deviation = Math.sqrt(variance);
    const upper = mean + multiplier * deviation;
    const lower = mean - multiplier * deviation;
    bandwidth[index] = Math.abs(mean) > 0 ? (upper - lower) / Math.abs(mean) : null;
  }
  return bandwidth;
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

/** Source-ported, signal-only STRATEGY-092 Bollinger bandwidth squeeze-release detector. Never places orders. */
export function detectVolBbSqueeze(input: VolBbSqueezeInput, now = Date.now()): VolBbSqueezeResult {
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
  const bandwidth = bollingerBandwidth(closes, 20, 2);
  const currentBandwidth = bandwidth.at(-1);
  const previousBandwidth = bandwidth.at(-2);
  const close = closes.at(-1);
  const previousClose = closes.at(-2);
  if (
    currentBandwidth === null || currentBandwidth === undefined ||
    previousBandwidth === null || previousBandwidth === undefined ||
    close === undefined || previousClose === undefined
  ) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_bollinger', ['bars']);
  }
  const recentSqueeze = bandwidth.slice(-5).some((value) => value !== null && value < 0.05);
  const squeezeRelease = recentSqueeze && currentBandwidth >= previousBandwidth;
  if (!squeezeRelease) {
    return decline(input, 'NO_SIGNAL', 'no_squeeze_release', undefined, {
      source: SOURCE,
      bandwidth: currentBandwidth,
      prevBandwidth: previousBandwidth,
    });
  }
  const direction: 'LONG' | 'SHORT' | null = close > previousClose ? 'LONG' : close < previousClose ? 'SHORT' : null;
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_direction', undefined, {
      source: SOURCE,
      bandwidth: currentBandwidth,
      prevBandwidth: previousBandwidth,
    });
  }
  const atr = simpleAtr(bars, 14);
  if (atr === null) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['bars']);
  const entry = resolveMid(input.quote, close);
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
    strength: 0.54,
    expectedHoldingPeriod: '1-10d',
    evidence: {
      source: SOURCE,
      bandwidth: currentBandwidth,
      prevBandwidth: previousBandwidth,
      atr14: atr,
    },
  };
}
