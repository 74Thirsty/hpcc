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

export interface TrendAdxDmiInput {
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

export type TrendAdxDmiResult = Decline | {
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
  expectedHoldingPeriod: '5-20d';
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'strat_trend_adx_dmi' as const;
const REQUIRED_BARS = 60;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-087.md';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

function decline(
  input: Partial<TrendAdxDmiInput> | null | undefined,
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

/**
 * Wilder-style smoothing that tolerates leading nulls. The upstream approximation
 * intended to smooth the non-null DX stream; seeding on the first complete valid
 * window makes the ADX/DMI trend gate executable instead of permanently null.
 */
function wilderAverage(values: readonly (number | null)[], period: number): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  const valid: number[] = [];
  let previous: number | null = null;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === null || !Number.isFinite(value)) continue;
    valid.push(value);
    if (valid.length < period) continue;
    if (previous === null) {
      previous = valid.slice(0, period).reduce((sum, item) => sum + item, 0) / period;
    } else {
      previous = (previous * (period - 1) + value) / period;
    }
    output[index] = previous;
  }
  return output;
}

/** Source-ported, signal-only STRATEGY-087 ADX/DMI trend detector. Never places orders. */
export function detectTrendAdxDmi(input: TrendAdxDmiInput, now = Date.now()): TrendAdxDmiResult {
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
  const tr: Array<number | null> = [];
  const plusDM: Array<number | null> = [];
  const minusDM: Array<number | null> = [];
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index];
    const previous = bars[index - 1];
    const previousClose = previous.close;
    tr.push(Math.max(current.high - current.low, Math.abs(current.high - previousClose), Math.abs(current.low - previousClose)));
    const upMove = current.high - previous.high;
    const downMove = previous.low - current.low;
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  const atrW = wilderAverage(tr, 14);
  const plusW = wilderAverage(plusDM, 14);
  const minusW = wilderAverage(minusDM, 14);
  const pdi = plusW.map((value, index) => value !== null && atrW[index] ? (100 * value) / atrW[index] : null);
  const mdi = minusW.map((value, index) => value !== null && atrW[index] ? (100 * value) / atrW[index] : null);
  const dx = pdi.map((value, index) => {
    const minusValue = mdi[index];
    if (value === null || minusValue === null || value + minusValue === 0) return null;
    return (100 * Math.abs(value - minusValue)) / (value + minusValue);
  });
  const adx = wilderAverage(dx, 14);
  const adxValue = adx.at(-1);
  const pdiValue = pdi.at(-1);
  const mdiValue = mdi.at(-1);
  const close = bars.at(-1)!.close;
  if (adxValue === null || adxValue === undefined || pdiValue === null || pdiValue === undefined || mdiValue === null || mdiValue === undefined) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_adx_dmi', ['bars']);
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (adxValue >= 20 && pdiValue > mdiValue) direction = 'LONG';
  if (adxValue >= 20 && mdiValue > pdiValue) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'adx_no_trend', undefined, { source: SOURCE, adx: adxValue, pdi: pdiValue, mdi: mdiValue });
  }
  const atr = simpleAtr(bars, 14);
  if (atr === null) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['bars']);
  const entry = resolveMid(input.quote, close);
  const stop = direction === 'LONG' ? entry - atr * 1.3 : entry + atr * 1.3;
  const target = direction === 'LONG' ? entry + atr * 2.5 : entry - atr * 2.5;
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
    expectedHoldingPeriod: '5-20d',
    evidence: { source: SOURCE, adx: adxValue, pdi: pdiValue, mdi: mdiValue, atr14: atr },
  };
}
