export interface BreakoutVolExpansionBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface BreakoutVolExpansionQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface BreakoutVolExpansionInput {
  instrument: string;
  timeframe: string;
  bars: readonly BreakoutVolExpansionBar[];
  quote?: BreakoutVolExpansionQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_vol_expansion';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type BreakoutVolExpansionResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_breakout_vol_expansion';
      strategyVersion: '1.0.0';
      instrument: string;
      timeframe: string;
      direction: 'LONG' | 'SHORT';
      entry: number;
      stop: number;
      target: number;
      strength: number;
      expectedHoldingPeriod?: string;
      evidence: Readonly<Record<string, unknown>>;
    };

const ID = 'strat_breakout_vol_expansion' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-065.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: BreakoutVolExpansionInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline {
  const result: Decline = {
    status,
    strategyId: ID,
    strategyVersion: VERSION,
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
  };
  if (missingData) return { ...result, missingData };
  if (evidence) return { ...result, evidence };
  return result;
}

function validateInput(input: BreakoutVolExpansionInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly BreakoutVolExpansionBar[]): boolean {
  if (!Array.isArray(bars)) return false;
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    if (!bar || !Number.isFinite(bar.high) || !Number.isFinite(bar.low) || !Number.isFinite(bar.close) ||
        !positive(bar.high) || !positive(bar.low) || !positive(bar.close) || bar.high < bar.low) return false;
    if (bar.open !== undefined && (!Number.isFinite(bar.open) || !positive(bar.open))) return false;
    if (bar.volume !== undefined && (!Number.isFinite(bar.volume) || bar.volume < 0)) return false;
    if (bar.timestamp !== undefined && !Number.isFinite(bar.timestamp)) return false;
    if (index > 0 && bar.timestamp !== undefined && bars[index - 1]?.timestamp !== undefined &&
        bar.timestamp <= bars[index - 1]!.timestamp!) return false;
  }
  return true;
}

function resolveQuoteMid(
  input: BreakoutVolExpansionInput,
  now: number,
): { ok: true; mid: number } | { ok: false; result: Decline } {
  const quote = input.quote;
  if (!quote || typeof quote !== 'object') {
    return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'missing_quote', ['quote']) };
  }
  if (!Number.isFinite(now)) {
    return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']) };
  }
  if (quote.observedAt != null || quote.maxAge != null) {
    if (!Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
        quote.maxAge! < 0 || now < quote.observedAt! || now - quote.observedAt! > quote.maxAge!) {
      return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']) };
    }
  }
  const hasBidAsk = quote.bid != null || quote.ask != null;
  if (hasBidAsk) {
    if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
      return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_quote', ['quote.bid', 'quote.ask']) };
    }
    return { ok: true, mid: (quote.bid + quote.ask) / 2 };
  }
  if (positive(quote.mid)) return { ok: true, mid: quote.mid };
  return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_quote', ['quote.mid']) };
}

function simpleAtr(bars: readonly BreakoutVolExpansionBar[], period: number): number | null {
  if (bars.length <= period) return null;
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index]!;
    const prior = bars[index - 1]!.close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - prior), Math.abs(bar.low - prior)));
  }
  const recent = ranges.slice(-period);
  if (recent.length !== period || recent.some((range) => !Number.isFinite(range) || range < 0)) return null;
  return recent.reduce((sum, range) => sum + range, 0) / period;
}

function wilderAtr(bars: readonly BreakoutVolExpansionBar[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(bars.length).fill(null);
  const trueRanges: Array<number | null> = [];
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index]!;
    if (!Number.isFinite(bar.high) || !Number.isFinite(bar.low)) {
      trueRanges.push(null);
      continue;
    }
    const previousClose = index > 0 ? bars[index - 1]?.close : null;
    if (previousClose == null || !Number.isFinite(previousClose)) {
      trueRanges.push(bar.high - bar.low);
    } else {
      trueRanges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose)));
    }
  }
  let previous: number | null = null;
  for (let index = 0; index < trueRanges.length; index += 1) {
    const range = trueRanges[index];
    if (range == null) continue;
    if (index < period - 1) continue;
    if (previous == null) {
      const seed = trueRanges.slice(0, period).filter((value): value is number => value != null && Number.isFinite(value));
      if (seed.length === period) {
        previous = seed.reduce((sum, value) => sum + value, 0) / period;
        out[index] = previous;
      }
      continue;
    }
    previous = (previous * (period - 1) + range) / period;
    out[index] = previous;
  }
  return out;
}

function donchian(bars: readonly BreakoutVolExpansionBar[], period: number): {
  upper: Array<number | null>;
  lower: Array<number | null>;
  mid: Array<number | null>;
} {
  const upper: Array<number | null> = Array(bars.length).fill(null);
  const lower: Array<number | null> = Array(bars.length).fill(null);
  const mid: Array<number | null> = Array(bars.length).fill(null);
  for (let index = period - 1; index < bars.length; index += 1) {
    const slice = bars.slice(index - period + 1, index + 1);
    const highs = slice.map((bar) => bar.high).filter(Number.isFinite);
    const lows = slice.map((bar) => bar.low).filter(Number.isFinite);
    if (highs.length !== period || lows.length !== period) continue;
    upper[index] = Math.max(...highs);
    lower[index] = Math.min(...lows);
    mid[index] = (upper[index]! + lower[index]!) / 2;
  }
  return { upper, lower, mid };
}

/** STRATEGY-065 port: ATR expansion plus Donchian(20) breakout with ATR(14) exits. */
export function detectBreakoutVolExpansion(
  input: BreakoutVolExpansionInput,
  now = Date.now(),
): BreakoutVolExpansionResult {
  validateInput(input);
  if (!Array.isArray(input.bars) || input.bars.length === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  }
  if (input.bars.length < 60) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  if (!validateBars(input.bars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const quote = resolveQuoteMid(input, now);
  if (!quote.ok) return quote.result;

  const closes = input.bars.map((bar) => bar.close);
  const atrSeries = wilderAtr(input.bars, 14);
  const av = atrSeries.at(-1) ?? null;
  const ap = atrSeries.at(-2) ?? null;
  const px = closes.at(-1) ?? null;
  const ppx = closes.at(-2) ?? null;
  const channel = donchian(input.bars, 20);
  const upper = channel.upper.at(-2) ?? null;
  const lower = channel.lower.at(-2) ?? null;
  if ([av, ap, px, ppx, upper, lower].some((value) => value == null)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr_or_donchian', ['atr14', 'donchian20']);
  }
  if (!(av! > ap! * 1.01 && (px! > upper! || px! < lower!))) {
    return decline(input, 'NO_SIGNAL', 'no_vol_expansion_breakout', undefined, {
      source: SOURCE, atr: av, prevAtr: ap, upper, lower, px, ppx,
    });
  }
  const direction: 'LONG' | 'SHORT' = px! > upper! ? 'LONG' : 'SHORT';
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 1.3 : entry + atr14 * 1.3;
  const target = direction === 'LONG' ? entry + atr14 * 2.3 : entry - atr14 * 2.3;
  return {
    status: 'SIGNAL',
    strategyId: ID,
    strategyVersion: VERSION,
    instrument: input.instrument,
    timeframe: input.timeframe,
    direction,
    entry,
    stop,
    target,
    strength: 0.58,
    expectedHoldingPeriod: '1-5d',
    evidence: { source: SOURCE, atr: av, prevAtr: ap, upper, lower, px, ppx, atr14 },
  };
}
