import { averageTrueRange } from '../indicators.ts';

export interface StrategyBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
  h?: number;
  l?: number;
  c?: number;
  o?: number;
}

export interface StrategyQuote {
  bid?: number;
  ask?: number;
  mid?: number;
  last?: number;
  price?: number;
  observedAt?: number;
  maxAge?: number;
}

export interface GarchCalibration {
  omega?: number;
  alpha?: number;
  beta?: number;
}

export interface QuantGarchVolatilityModelInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
  returnsSeries?: readonly number[];
  garchCalibration?: GarchCalibration;
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_garch_volatility_model';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_garch_volatility_model';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: number;
  expectedHoldingPeriod?: string;
  evidence: {
    source: 'stratagem:agent/strategies/STRATEGY-039.md';
    garchVol: number;
    hv20: number;
    proxy: true;
    atr14: number;
    omega: number;
    alpha: number;
    beta: number;
  };
};

export type QuantGarchVolatilityModelResult = Decline | Signal;

const ID = 'quant_garch_volatility_model' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-039.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: QuantGarchVolatilityModelInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline => ({
  status, strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
  reason, ...(missingData ? { missingData } : {}), ...(evidence ? { evidence } : {}),
});

function normalizeBars(raw: readonly StrategyBar[]): NormalizedBar[] | null {
  const bars: NormalizedBar[] = [];
  let previousTimestamp: number | null = null;
  for (const bar of raw) {
    if (!bar || typeof bar !== 'object') return null;
    const high = finite(bar.high) ? bar.high : finite(bar.h) ? bar.h : null;
    const low = finite(bar.low) ? bar.low : finite(bar.l) ? bar.l : null;
    const close = finite(bar.close) ? bar.close : finite(bar.c) ? bar.c : null;
    const open = finite(bar.open) ? bar.open : finite(bar.o) ? bar.o : null;
    if (!positive(high) || !positive(low) || !positive(close) || high < low) return null;
    if (open !== null && !positive(open)) return null;
    if (bar.timestamp !== undefined) {
      if (!finite(bar.timestamp) || (previousTimestamp !== null && bar.timestamp <= previousTimestamp)) return null;
      previousTimestamp = bar.timestamp;
    }
    let volume: number | null = null;
    if (bar.volume !== undefined) {
      if (!finite(bar.volume) || bar.volume < 0) return null;
      volume = bar.volume;
    }
    bars.push({ timestamp: bar.timestamp ?? null, high, low, close, open, volume });
  }
  return bars;
}

function validateQuote(quote: StrategyQuote | undefined): boolean {
  if (quote === undefined || quote === null) return true;
  if (typeof quote !== 'object') return false;
  for (const value of [quote.bid, quote.ask, quote.mid, quote.last, quote.price]) {
    if (value !== undefined && value !== null && !positive(value)) return false;
  }
  if (positive(quote.bid) && positive(quote.ask) && quote.ask < quote.bid) return false;
  if (quote.observedAt !== undefined && quote.observedAt !== null && !finite(quote.observedAt)) return false;
  if (quote.maxAge !== undefined && quote.maxAge !== null && (!finite(quote.maxAge) || quote.maxAge < 0)) return false;
  return true;
}

function resolveMidEntry(quote: StrategyQuote | undefined, fallback: number): number {
  if (quote) {
    if (positive(quote.mid)) return quote.mid;
    if (positive(quote.bid) && positive(quote.ask) && quote.ask >= quote.bid) return (quote.bid + quote.ask) / 2;
    if (positive(quote.bid)) return quote.bid;
    if (positive(quote.ask)) return quote.ask;
    if (positive(quote.last)) return quote.last;
    if (positive(quote.price)) return quote.price;
  }
  return fallback;
}

function historicalVolatility(values: readonly number[], period = 20): number | null {
  const index = values.length - 1;
  if (index < period) return null;
  const returns: number[] = [];
  for (let cursor = index - period + 1; cursor <= index; cursor += 1) {
    const previous = values[cursor - 1];
    const current = values[cursor];
    if (!positive(previous) || !positive(current)) return null;
    returns.push(Math.log(current / previous));
  }
  if (returns.length !== period) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / period;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (period - 1);
  return Math.sqrt(variance) * Math.sqrt(252);
}

/** STRATEGY-039 source-ported GARCH(1,1) variance-update detector; emits signals only. */
export function detectQuantGarchVolatilityModel(input: QuantGarchVolatilityModelInput): QuantGarchVolatilityModelResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);

  const closes = normalized.map((bar) => bar.close);
  if (closes.length < 120) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);

  let returns: number[];
  if (input.returnsSeries !== undefined) {
    if (!Array.isArray(input.returnsSeries) || input.returnsSeries.some((value) => !finite(value))) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_returns', ['returns_series']);
    }
    returns = [...input.returnsSeries];
  } else {
    returns = [];
    for (let index = 1; index < closes.length; index += 1) {
      if (positive(closes[index - 1]) && positive(closes[index])) returns.push(Math.log(closes[index] / closes[index - 1]));
    }
  }
  if (returns.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_returns', ['returns_series']);

  const calibration = input.garchCalibration;
  if (calibration !== undefined && (calibration === null || typeof calibration !== 'object')) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_garch_calibration', ['garch_calibration']);
  }
  const omega = calibration?.omega ?? 0.000001;
  const alpha = calibration?.alpha ?? 0.1;
  const beta = calibration?.beta ?? 0.85;
  if (!finite(omega) || !finite(alpha) || !finite(beta) || omega < 0 || alpha < 0 || beta < 0 || alpha + beta >= 1) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_garch_calibration', ['garch_calibration']);
  }

  let variance = returns.slice(0, 20).reduce((sum, value) => sum + value * value, 0) / 20;
  for (const value of returns.slice(20)) variance = omega + alpha * value * value + beta * variance;
  const garchVol = Math.sqrt(variance) * Math.sqrt(252);
  const hv20 = historicalVolatility(closes, 20);
  if (hv20 === null || !finite(hv20)) return decline(input, 'INSUFFICIENT_DATA', 'missing_hv', ['historical_volatility_20']);
  const direction: 'LONG' | 'SHORT' | null = garchVol < hv20 * 0.9 ? 'LONG' : garchVol > hv20 * 1.1 ? 'SHORT' : null;
  if (direction === null) {
    return decline(input, 'NO_SIGNAL', 'garch_neutral', undefined, { source: SOURCE, garchVol, hv20, proxy: true, omega, alpha, beta });
  }
  const atr14 = averageTrueRange(normalized, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const entry = resolveMidEntry(input.quote, closes[closes.length - 1]);
  const stop = direction === 'LONG' ? entry - atr14 * 1.2 : entry + atr14 * 1.2;
  const target = direction === 'LONG' ? entry + atr14 * 2.0 : entry - atr14 * 2.0;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.35, expectedHoldingPeriod: '1-10d',
    evidence: { source: SOURCE, garchVol, hv20, proxy: true, atr14, omega, alpha, beta },
  };
}
