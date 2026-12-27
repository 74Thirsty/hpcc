export interface BreakoutRangeCompressionBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface BreakoutRangeCompressionQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface BreakoutRangeCompressionInput {
  instrument: string;
  timeframe: string;
  bars: readonly BreakoutRangeCompressionBar[];
  quote?: BreakoutRangeCompressionQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_range_compression';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type BreakoutRangeCompressionResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_breakout_range_compression';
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

const ID = 'strat_breakout_range_compression' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-062.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: BreakoutRangeCompressionInput,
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

function validateInput(input: BreakoutRangeCompressionInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly BreakoutRangeCompressionBar[]): boolean {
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
  input: BreakoutRangeCompressionInput,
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

function simpleAtr(bars: readonly BreakoutRangeCompressionBar[], period: number): number | null {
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

function smaArray(values: readonly number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    const slice = values.slice(index - period + 1, index + 1);
    if (slice.length === period && slice.every(Number.isFinite)) {
      out[index] = slice.reduce((sum, value) => sum + value, 0) / period;
    }
  }
  return out;
}

function emaArray(values: readonly number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let previous = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  out[period - 1] = previous;
  for (let index = period; index < values.length; index += 1) {
    previous = values[index]! * k + previous * (1 - k);
    out[index] = previous;
  }
  return out;
}

function wilderAtr(bars: readonly BreakoutRangeCompressionBar[], period: number): Array<number | null> {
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

function bollinger(values: readonly number[], period: number, mult: number): {
  mid: Array<number | null>;
  upper: Array<number | null>;
  lower: Array<number | null>;
  bandwidth: Array<number | null>;
} {
  const mid = smaArray(values, period);
  const upper: Array<number | null> = Array(values.length).fill(null);
  const lower: Array<number | null> = Array(values.length).fill(null);
  const bandwidth: Array<number | null> = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    const mean = mid[index];
    if (mean == null) continue;
    const slice = values.slice(index - period + 1, index + 1);
    if (slice.length !== period || slice.some((value) => !Number.isFinite(value))) continue;
    const variance = slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    upper[index] = mean + mult * sd;
    lower[index] = mean - mult * sd;
    bandwidth[index] = mean !== 0 ? (upper[index]! - lower[index]!) / Math.abs(mean) : null;
  }
  return { mid, upper, lower, bandwidth };
}

function keltner(bars: readonly BreakoutRangeCompressionBar[], emaPeriod: number, atrPeriod: number, mult: number): {
  mid: Array<number | null>;
  upper: Array<number | null>;
  lower: Array<number | null>;
} {
  const closes = bars.map((bar) => bar.close);
  const mid = emaArray(closes, emaPeriod);
  const atr = wilderAtr(bars, atrPeriod);
  const upper = mid.map((value, index) => (value != null && atr[index] != null ? value + mult * atr[index]! : null));
  const lower = mid.map((value, index) => (value != null && atr[index] != null ? value - mult * atr[index]! : null));
  return { mid, upper, lower };
}

function bollingerSqueeze(bars: readonly BreakoutRangeCompressionBar[]): Array<{
  squeeze: boolean | null;
  bbUpper: number | null;
  bbLower: number | null;
  kcUpper: number | null;
  kcLower: number | null;
}> {
  const closes = bars.map((bar) => bar.close);
  const bb = bollinger(closes, 20, 2);
  const kc = keltner(bars, 20, 10, 1.5);
  return closes.map((_, index) => {
    const squeeze = bb.upper[index] != null && kc.upper[index] != null && bb.lower[index] != null && kc.lower[index] != null
      ? (bb.upper[index]! < kc.upper[index]! && bb.lower[index]! > kc.lower[index]!)
      : null;
    return {
      squeeze,
      bbUpper: bb.upper[index] ?? null,
      bbLower: bb.lower[index] ?? null,
      kcUpper: kc.upper[index] ?? null,
      kcLower: kc.lower[index] ?? null,
    };
  });
}

/** STRATEGY-062 port: Bollinger/Keltner squeeze release with ATR(14) exits. */
export function detectBreakoutRangeCompression(
  input: BreakoutRangeCompressionInput,
  now = Date.now(),
): BreakoutRangeCompressionResult {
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
  const squeezeSeries = bollingerSqueeze(input.bars);
  const cur = squeezeSeries.at(-1);
  const previous = squeezeSeries.at(-2);
  const px = closes.at(-1);
  const ppx = closes.at(-2);
  if (!cur || !previous || px == null || ppx == null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_squeeze', ['bars']);
  }
  const bb = bollinger(closes, 20, 2);
  const lookbackSq = squeezeSeries.slice(-30);
  const wasSqueeze = lookbackSq.some((item) => item?.squeeze === true);
  const recentSqueezeIdx = lookbackSq.length - 1 - [...lookbackSq].reverse().findIndex((item) => item?.squeeze === true);
  const barsSinceSqueeze = wasSqueeze ? (lookbackSq.length - 1 - recentSqueezeIdx) : Infinity;
  const bandwidth = bb.bandwidth.at(-1) ?? null;
  const prevBw = bb.bandwidth.at(-2) ?? null;
  const release = cur.squeeze === false || (bandwidth != null && prevBw != null && bandwidth > prevBw);
  if (!(wasSqueeze && release && barsSinceSqueeze <= 20)) {
    return decline(input, 'NO_SIGNAL', 'no_squeeze_release', undefined, {
      source: SOURCE, wasSqueeze, release, barsSinceSqueeze, bandwidth, prevBw,
    });
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (px > ppx) direction = 'LONG';
  else if (px < ppx) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_direction', undefined, { source: SOURCE, px, ppx });
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 1.3 : entry + atr14 * 1.3;
  const target = direction === 'LONG' ? entry + atr14 * 2.4 : entry - atr14 * 2.4;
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
    strength: 0.6,
    expectedHoldingPeriod: '1-10d',
    evidence: { source: SOURCE, wasSqueeze, release, px, bandwidth, prevBw, atr14, barsSinceSqueeze },
  };
}
