export interface MomRsiTrendBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface MomRsiTrendQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface MomRsiTrendInput {
  instrument: string;
  timeframe: string;
  bars: readonly MomRsiTrendBar[];
  quote?: MomRsiTrendQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mom_rsi_trend';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type MomRsiTrendResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_mom_rsi_trend';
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

const ID = 'strat_mom_rsi_trend' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-069.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: MomRsiTrendInput,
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

function validateInput(input: MomRsiTrendInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly MomRsiTrendBar[]): boolean {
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
  input: MomRsiTrendInput,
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

function simpleAtr(bars: readonly MomRsiTrendBar[], period: number): number | null {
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

function rsi(values: readonly number[], period = 14): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period + 1) return output;
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const delta = values[index]! - values[index - 1]!;
    if (!Number.isFinite(delta)) continue;
    if (delta >= 0) gains += delta;
    else losses += Math.abs(delta);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  output[period] = averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss);
  for (let index = period + 1; index < values.length; index += 1) {
    const delta = values[index]! - values[index - 1]!;
    const gain = Number.isFinite(delta) && delta > 0 ? delta : 0;
    const loss = Number.isFinite(delta) && delta < 0 ? Math.abs(delta) : 0;
    averageGain = (averageGain * (period - 1) + gain) / period;
    averageLoss = (averageLoss * (period - 1) + loss) / period;
    output[index] = averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss);
  }
  return output;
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

/** STRATEGY-069 port: price above/below EMA(50) with RSI(14) on the trend side. */
export function detectMomRsiTrend(
  input: MomRsiTrendInput,
  now = Date.now(),
): MomRsiTrendResult {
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
  const rsiSeries = rsi(closes, 14);
  const r = rsiSeries.at(-1);
  const pr = rsiSeries.at(-2);
  const ema50Series = emaArray(closes, 50);
  const e50 = ema50Series.at(-1);
  const px = closes.at(-1);
  if (r == null || pr == null || e50 == null || px == null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_features', ['bars', 'rsi14', 'ema50']);
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (px > e50 && r >= 50 && r >= pr) direction = 'LONG';
  if (px < e50 && r <= 50 && r <= pr) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_rsi_trend_momentum', undefined, {
      source: SOURCE, rsi: r, prevRsi: pr, ema50: e50, px,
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
    strength: 0.5,
    expectedHoldingPeriod: '2-10d',
    evidence: { source: SOURCE, rsi: r, prevRsi: pr, ema50: e50, px, atr14 },
  };
}
