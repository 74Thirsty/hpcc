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

export interface KalmanStateSpaceModel {
  q?: number;
  r?: number;
  initialCovariance?: number;
}

export interface QuantKalmanFilterInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
  stateSpaceModel?: KalmanStateSpaceModel;
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_kalman_filter';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_kalman_filter';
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
    source: 'stratagem:agent/strategies/STRATEGY-040.md';
    px: number;
    kalman: number;
    prevKalman: number;
    atr14: number;
    q: number;
    r: number;
  };
};

export type QuantKalmanFilterResult = Decline | Signal;

const ID = 'quant_kalman_filter' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-040.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: QuantKalmanFilterInput,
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

/** STRATEGY-040 source-ported 1D Kalman price-level trend detector; emits signals only. */
export function detectQuantKalmanFilter(input: QuantKalmanFilterInput): QuantKalmanFilterResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);
  if (normalized.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);

  const model = input.stateSpaceModel;
  if (model !== undefined && (model === null || typeof model !== 'object')) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_state_space_model', ['state_space_model']);
  }
  const q = model?.q ?? 0.01;
  const r = model?.r ?? 0.1;
  const initialCovariance = model?.initialCovariance ?? 1;
  if (!finite(q) || q < 0 || !positive(r) || !positive(initialCovariance)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_state_space_model', ['state_space_model']);
  }

  const closes = normalized.map((bar) => bar.close);
  let estimate = closes[0];
  let covariance = initialCovariance;
  const filtered: number[] = [];
  for (const observation of closes) {
    covariance += q;
    const gain = covariance / (covariance + r);
    estimate += gain * (observation - estimate);
    covariance = (1 - gain) * covariance;
    filtered.push(estimate);
  }
  const px = closes[closes.length - 1];
  const kalman = filtered[filtered.length - 1];
  const prevKalman = filtered[filtered.length - 2];
  const direction: 'LONG' | 'SHORT' | null = px > kalman && kalman > prevKalman ? 'LONG'
    : px < kalman && kalman < prevKalman ? 'SHORT' : null;
  if (direction === null) {
    return decline(input, 'NO_SIGNAL', 'kalman_neutral', undefined, { source: SOURCE, px, kalman, prevKalman });
  }
  const atr14 = averageTrueRange(normalized, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const entry = resolveMidEntry(input.quote, px);
  const stop = direction === 'LONG' ? entry - atr14 * 1.0 : entry + atr14 * 1.0;
  const target = direction === 'LONG' ? entry + atr14 * 1.8 : entry - atr14 * 1.8;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.42, expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, px, kalman, prevKalman, atr14, q, r },
  };
}
