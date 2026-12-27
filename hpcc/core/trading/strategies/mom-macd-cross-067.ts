export interface MomMacdCrossBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface MomMacdCrossQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface MomMacdCrossInput {
  instrument: string;
  timeframe: string;
  bars: readonly MomMacdCrossBar[];
  quote?: MomMacdCrossQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mom_macd_cross';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type MomMacdCrossResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_mom_macd_cross';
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

const ID = 'strat_mom_macd_cross' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-067.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: MomMacdCrossInput,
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

function validateInput(input: MomMacdCrossInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly MomMacdCrossBar[]): boolean {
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
  input: MomMacdCrossInput,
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

function simpleAtr(bars: readonly MomMacdCrossBar[], period: number): number | null {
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

function emaArray(values: readonly (number | null)[], period: number, nullAsZero = false): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period) return out;
  const normalized = values.map((value) => (value == null ? (nullAsZero ? 0 : Number.NaN) : value));
  if (normalized.slice(0, period).some((value) => !Number.isFinite(value))) return out;
  const k = 2 / (period + 1);
  let previous = normalized.slice(0, period).reduce((sum, value) => sum + value!, 0) / period;
  out[period - 1] = previous;
  for (let index = period; index < normalized.length; index += 1) {
    const value = normalized[index]!;
    const effective = Number.isFinite(value) ? value : (nullAsZero ? 0 : previous);
    previous = effective * k + previous * (1 - k);
    out[index] = previous;
  }
  return out;
}

/** STRATEGY-067 port: MACD(12,26) vs EMA(9) signal cross/momentum with ATR(14) exits. */
export function detectMomMacdCross(
  input: MomMacdCrossInput,
  now = Date.now(),
): MomMacdCrossResult {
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
  if (closes.length < 40) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  const ema12 = emaArray(closes, 12);
  const ema26 = emaArray(closes, 26);
  const macd: Array<number | null> = closes.map((_, index) =>
    ema12[index] != null && ema26[index] != null ? ema12[index]! - ema26[index]! : null);
  const validMacd = macd.filter((value): value is number => value != null);
  if (validMacd.length < 20) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_macd', ['bars']);
  }
  const signal = emaArray(macd, 9, true);
  const m1 = macd.at(-1);
  const m2 = macd.at(-2);
  const s1 = signal.at(-1);
  const s2 = signal.at(-2);
  const px = closes.at(-1);
  if ([m1, m2, s1, s2, px].some((value) => value == null)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_macd', ['bars']);
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (m2! <= s2! && m1! > s1!) direction = 'LONG';
  if (m2! >= s2! && m1! < s1!) direction = 'SHORT';
  if (!direction) direction = m1! > s1! ? 'LONG' : m1! < s1! ? 'SHORT' : null;
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_macd_signal', undefined, {
      source: SOURCE, macd: m1, signal: s1, prevMacd: m2, prevSignal: s2,
    });
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 1.1 : entry + atr14 * 1.1;
  const target = direction === 'LONG' ? entry + atr14 * 2.0 : entry - atr14 * 2.0;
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
    strength: 0.52,
    expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, macd: m1, signal: s1, prevMacd: m2, prevSignal: s2, px, atr14 },
  };
}
