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

export interface VolRegimeInput {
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

export type VolRegimeResult = Decline | {
  status: 'SIGNAL';
  strategyId: typeof ID;
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.45;
  expectedHoldingPeriod: '2-10d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'strat_vol_regime' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-095.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<VolRegimeInput> | null | undefined,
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

function historicalVolatility(values: readonly number[], period = 20): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  for (let index = period; index < values.length; index += 1) {
    const returns: number[] = [];
    let valid = true;
    for (let cursor = index - period + 1; cursor <= index; cursor += 1) {
      const previous = values[cursor - 1];
      const current = values[cursor];
      if (!positive(previous) || !positive(current)) {
        valid = false;
        break;
      }
      returns.push(Math.log(current / previous));
    }
    if (!valid || returns.length !== period) continue;
    const mean = returns.reduce((sum, value) => sum + value, 0) / period;
    const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (period - 1);
    output[index] = Math.sqrt(variance) * Math.sqrt(252);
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

/** Source-ported, signal-only STRATEGY-095 volatility regime detector. Never places orders. */
export function detectVolRegime(input: VolRegimeInput, now = Date.now()): VolRegimeResult {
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
  const hv = historicalVolatility(closes, 20);
  const currentHv = hv.at(-1);
  const previousHv = hv.length >= 6 ? hv.at(-6) : null;
  const close = closes.at(-1);
  const closeFiveBack = closes.length >= 5 ? closes.at(-5) : undefined;
  if (
    currentHv === null || currentHv === undefined ||
    previousHv === null || previousHv === undefined ||
    close === undefined || closeFiveBack === undefined
  ) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_hv', ['bars']);
  }
  const rising = currentHv > previousHv * 1.1;
  const falling = currentHv < previousHv * 0.9;
  const direction: 'LONG' | 'SHORT' | null = rising
    ? (close > closeFiveBack ? 'LONG' : 'SHORT')
    : falling
      ? (close > closeFiveBack ? 'LONG' : 'SHORT')
      : null;
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'vol_regime_neutral', undefined, {
      source: SOURCE,
      hv20: currentHv,
      prevHv: previousHv,
      rising,
      falling,
    });
  }
  const atr = simpleAtr(bars, 14);
  if (atr === null) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['bars']);
  const entry = resolveMid(input.quote, close);
  const stop = direction === 'LONG' ? entry - atr * 1.2 : entry + atr * 1.2;
  const target = direction === 'LONG' ? entry + atr * 2.0 : entry - atr * 2.0;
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
    strength: 0.45,
    expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, hv20: currentHv, prevHv: previousHv, rising, falling, atr14: atr },
  };
}
