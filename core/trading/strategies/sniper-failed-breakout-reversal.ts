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

export interface SniperFailedBreakoutReversalInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'sniper_failed_breakout_reversal';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'sniper_failed_breakout_reversal';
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
    source: 'stratagem:agent/strategies/STRATEGY-053.md';
    high: number;
    low: number;
    prevH: number;
    prevL: number;
    lastC: number;
    atr14: number;
  };
};

export type SniperFailedBreakoutReversalResult = Decline | Signal;

const ID = 'sniper_failed_breakout_reversal' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-053.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: SniperFailedBreakoutReversalInput,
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

/** STRATEGY-053 source-ported sniper failed breakout reversal detector; emits signals only. */
export function detectSniperFailedBreakoutReversal(input: SniperFailedBreakoutReversalInput): SniperFailedBreakoutReversalResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);
  if (normalized.length < 3) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);

  const look = normalized.slice(-40, -2);
  if (look.length < 1) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const high = Math.max(...look.map((bar) => bar.high));
  const low = Math.min(...look.map((bar) => bar.low));
  const prev = normalized[normalized.length - 2];
  const last = normalized[normalized.length - 1];
  const atr14 = averageTrueRange(normalized, 14);
  if (!finite(high) || !finite(low) || atr14 === null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_features', ['bars', 'atr14']);
  }
  const prevH = prev.high;
  const prevL = prev.low;
  const lastC = last.close;
  const failedUp = prevH > high && lastC < high;
  const failedDown = prevL < low && lastC > low;
  if (!failedUp && !failedDown) return decline(input, 'NO_SIGNAL', 'no_failed_breakout');
  const direction: 'LONG' | 'SHORT' = failedUp ? 'SHORT' : 'LONG';
  const entry = resolveDirectionalEntry(input.quote, direction, lastC);
  const stop = direction === 'SHORT' ? prevH + atr14 * 0.25 : prevL - atr14 * 0.25;
  const target = direction === 'SHORT' ? entry - atr14 * 1.3 : entry + atr14 * 1.3;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.6, expectedHoldingPeriod: '1h-2d',
    evidence: { source: SOURCE, high, low, prevH, prevL, lastC, atr14 },
  };
}
