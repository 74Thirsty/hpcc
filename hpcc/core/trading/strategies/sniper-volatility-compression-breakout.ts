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

export interface SniperVolatilityCompressionBreakoutInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'sniper_volatility_compression_breakout';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'sniper_volatility_compression_breakout';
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
    source: 'stratagem:agent/strategies/STRATEGY-057.md';
    rvRecent: number;
    rvPrior: number;
    last: number;
    atr14: number;
  };
};

export type SniperVolatilityCompressionBreakoutResult = Decline | Signal;

const ID = 'sniper_volatility_compression_breakout' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-057.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: SniperVolatilityCompressionBreakoutInput,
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

function resolveDirectionalEntry(quote: StrategyQuote | undefined, direction: 'LONG' | 'SHORT', fallback: number): number {
  if (quote) {
    if (direction === 'LONG') {
      if (positive(quote.ask)) return quote.ask;
      if (positive(quote.mid)) return quote.mid;
      if (positive(quote.bid)) return quote.bid;
    } else {
      if (positive(quote.bid)) return quote.bid;
      if (positive(quote.mid)) return quote.mid;
      if (positive(quote.ask)) return quote.ask;
    }
    if (positive(quote.last)) return quote.last;
    if (positive(quote.price)) return quote.price;
  }
  return fallback;
}

function realizedVolatility(values: readonly number[], period: number): number | null {
  if (values.length < period + 1) return null;
  const returns: number[] = [];
  for (let index = values.length - period; index < values.length; index += 1) {
    const previous = values[index - 1];
    const current = values[index];
    if (previous > 0 && current > 0) returns.push(Math.log(current / previous));
  }
  if (returns.length < 2) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252);
}

/** STRATEGY-057 source-ported volatility compression breakout sniper detector; emits signals only. */
export function detectSniperVolatilityCompressionBreakout(input: SniperVolatilityCompressionBreakoutInput): SniperVolatilityCompressionBreakoutResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);

  const closes = normalized.map((bar) => bar.close);
  if (closes.length < 40) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const recent = closes.slice(-10);
  const prior = closes.slice(-30, -10);
  const rvRecent = realizedVolatility(recent, 9);
  const rvPrior = realizedVolatility(prior, 19);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 2];
  const atr14 = averageTrueRange(normalized, 14);
  if (rvRecent === null || rvPrior === null || !finite(last) || !finite(prev) || atr14 === null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_features', ['bars', 'atr14']);
  }
  const compressed = rvRecent < rvPrior * 0.75;
  const recentHigh = Math.max(...closes.slice(-20, -1));
  const recentLow = Math.min(...closes.slice(-20, -1));
  const breakoutUp = last > recentHigh && last > prev;
  const breakoutDown = last < recentLow && last < prev;
  if (!compressed || (!breakoutUp && !breakoutDown)) {
    return decline(input, 'NO_SIGNAL', 'no_compression_breakout', undefined, {
      source: SOURCE, rvRecent, rvPrior, compressed, breakoutUp, breakoutDown,
    });
  }
  const direction: 'LONG' | 'SHORT' = breakoutUp ? 'LONG' : 'SHORT';
  const entry = resolveDirectionalEntry(input.quote, direction, last);
  const stop = direction === 'LONG' ? entry - atr14 * 1.0 : entry + atr14 * 1.0;
  const target = direction === 'LONG' ? entry + atr14 * 1.8 : entry - atr14 * 1.8;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.58, expectedHoldingPeriod: '1h-3d',
    evidence: { source: SOURCE, rvRecent, rvPrior, last, atr14 },
  };
}
