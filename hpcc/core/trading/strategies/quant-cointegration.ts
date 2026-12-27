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

export interface QuantCointegrationInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
  pairBars?: readonly StrategyBar[];
  pairCloses?: readonly number[];
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_cointegration';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'quant_cointegration';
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
    source: 'stratagem:agent/strategies/STRATEGY-037.md';
    zscore: number;
    beta: number;
    alpha: number;
    atr14: number;
    spreadLength: number;
  };
};

export type QuantCointegrationResult = Decline | Signal;

const ID = 'quant_cointegration' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-037.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: QuantCointegrationInput,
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

function validateQuote(quote: StrategyQuote | undefined): { ok: true } | { ok: false } {
  if (quote === undefined || quote === null) return { ok: true };
  if (typeof quote !== 'object') return { ok: false };
  for (const value of [quote.bid, quote.ask, quote.mid, quote.last, quote.price]) {
    if (value !== undefined && value !== null && !positive(value)) return { ok: false };
  }
  if (positive(quote.bid) && positive(quote.ask) && quote.ask < quote.bid) return { ok: false };
  if (quote.observedAt !== undefined && quote.observedAt !== null && !finite(quote.observedAt)) return { ok: false };
  if (quote.maxAge !== undefined && quote.maxAge !== null && (!finite(quote.maxAge) || quote.maxAge < 0)) return { ok: false };
  return { ok: true };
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

function zScoreLast(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const window = values.slice(-period);
  const mean = window.reduce((sum, value) => sum + value, 0) / period;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
  const deviation = Math.sqrt(variance);
  if (!(deviation > 0)) return 0;
  return (values[values.length - 1] - mean) / deviation;
}

/** STRATEGY-037 source-ported cointegration spread detector; emits signals only. */
export function detectQuantCointegration(input: QuantCointegrationInput): QuantCointegrationResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote).ok) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);

  let pairCloses: number[];
  if (input.pairBars !== undefined) {
    if (!Array.isArray(input.pairBars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['pairBars']);
    const normalizedPair = normalizeBars(input.pairBars);
    if (normalizedPair === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['pairBars']);
    pairCloses = normalizedPair.map((bar) => bar.close);
  } else if (input.pairCloses !== undefined) {
    if (!Array.isArray(input.pairCloses) || input.pairCloses.some((value) => !positive(value))) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['pairCloses']);
    }
    pairCloses = [...input.pairCloses];
  } else {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_pair_series', ['paired_asset_series']);
  }

  const closes = normalized.map((bar) => bar.close);
  const length = Math.min(closes.length, pairCloses.length);
  if (length < 60) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const a = closes.slice(-length);
  const b = pairCloses.slice(-length);
  const meanA = a.reduce((sum, value) => sum + value, 0) / length;
  const meanB = b.reduce((sum, value) => sum + value, 0) / length;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < length; index += 1) {
    numerator += (b[index] - meanB) * (a[index] - meanA);
    denominator += (b[index] - meanB) ** 2;
  }
  const beta = denominator !== 0 ? numerator / denominator : 0;
  const alpha = meanA - beta * meanB;
  const spread = a.map((value, index) => value - (alpha + beta * b[index]));
  const zscore = zScoreLast(spread, 30);
  if (zscore === null) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_spread_history', ['spread_history']);
  const direction: 'LONG' | 'SHORT' | null = zscore <= -1.5 ? 'LONG' : zscore >= 1.5 ? 'SHORT' : null;
  if (direction === null) {
    return decline(input, 'NO_SIGNAL', 'cointegration_spread_neutral', undefined, { source: SOURCE, zscore, beta, alpha });
  }
  const atr14 = averageTrueRange(normalized, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const entry = resolveMidEntry(input.quote, a[a.length - 1]);
  const stop = direction === 'LONG' ? entry - atr14 * 1.0 : entry + atr14 * 1.0;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.45, expectedHoldingPeriod: '1-10d',
    evidence: { source: SOURCE, zscore, beta, alpha, atr14, spreadLength: spread.length },
  };
}
