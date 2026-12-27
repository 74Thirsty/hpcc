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

export interface StratBreakoutDonchianInput {
  instrument: string;
  timeframe: string;
  bars: readonly StrategyBar[];
  quote?: StrategyQuote;
}

type NormalizedBar = { timestamp: number | null; high: number; low: number; close: number; open: number | null; volume: number | null };

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_donchian';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

type Signal = {
  status: 'SIGNAL';
  strategyId: 'strat_breakout_donchian';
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
    source: 'stratagem:agent/strategies/STRATEGY-058.md';
    px: number;
    upper: number;
    lower: number;
    atr14: number;
  };
};

export type StratBreakoutDonchianResult = Decline | Signal;

const ID = 'strat_breakout_donchian' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-058.md' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

const decline = (
  input: StratBreakoutDonchianInput,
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

function donchianAt(bars: readonly NormalizedBar[], index: number, period: number): { upper: number; lower: number } | null {
  if (index < period - 1) return null;
  const slice = bars.slice(index - period + 1, index + 1);
  const highs = slice.map((bar) => bar.high);
  const lows = slice.map((bar) => bar.low);
  if (highs.some((value) => !finite(value)) || lows.some((value) => !finite(value))) return null;
  return { upper: Math.max(...highs), lower: Math.min(...lows) };
}

/** STRATEGY-058 source-ported Donchian(20) breakout detector; emits signals only. */
export function detectStratBreakoutDonchian(input: StratBreakoutDonchianInput): StratBreakoutDonchianResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim()
    || typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const normalized = normalizeBars(input.bars);
  if (normalized === null) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  if (!validateQuote(input.quote)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote']);

  const px = normalized.length > 0 ? normalized[normalized.length - 1].close : null;
  const previousIndex = normalized.length - 2;
  const previousDonchian = previousIndex >= 0 ? donchianAt(normalized, previousIndex, 20) : null;
  if (px === null || previousDonchian === null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_donchian', ['donchian_20']);
  }
  const direction: 'LONG' | 'SHORT' | null = px > previousDonchian.upper ? 'LONG' : px < previousDonchian.lower ? 'SHORT' : null;
  if (direction === null) {
    return decline(input, 'NO_SIGNAL', 'no_donchian_breakout', undefined, {
      source: SOURCE, px, upper: previousDonchian.upper, lower: previousDonchian.lower,
    });
  }
  const atr14 = averageTrueRange(normalized, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const entry = resolveMidEntry(input.quote, px);
  const stop = direction === 'LONG' ? entry - atr14 * 1.4 : entry + atr14 * 1.4;
  const target = direction === 'LONG' ? entry + atr14 * 2.5 : entry - atr14 * 2.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop, target, strength: 0.58, expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, px, upper: previousDonchian.upper, lower: previousDonchian.lower, atr14 },
  };
}
