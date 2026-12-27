export interface MrCointegrationBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface MrCointegrationQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface MrCointegrationInput {
  instrument: string;
  timeframe: string;
  bars: readonly MrCointegrationBar[];
  quote?: MrCointegrationQuote | null;
  pairBars?: readonly (MrCointegrationBar | number)[] | null;
  pairCloses?: readonly number[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mr_cointegration';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type MrCointegrationResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_mr_cointegration';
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

const ID = 'strat_mr_cointegration' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-071.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: MrCointegrationInput,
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

function validateInput(input: MrCointegrationInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly MrCointegrationBar[]): boolean {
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
  input: MrCointegrationInput,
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

function simpleAtr(bars: readonly MrCointegrationBar[], period: number): number | null {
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

function zScoreArray(values: readonly number[], period: number): Array<number | null> {
  const mean = smaArray(values, period);
  return values.map((value, index) => {
    if (index < period - 1 || mean[index] == null) return null;
    const slice = values.slice(index - period + 1, index + 1);
    if (slice.length !== period || slice.some((item) => !Number.isFinite(item))) return null;
    const variance = slice.reduce((sum, item) => sum + (item - mean[index]!) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    return sd > 0 ? (value - mean[index]!) / sd : 0;
  });
}

function linearRegression(values: readonly number[], period: number): Array<{ slope: number; intercept: number; predicted: number } | null> {
  const out: Array<{ slope: number; intercept: number; predicted: number } | null> = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    let ok = true;
    for (let offset = 0; offset < period; offset += 1) {
      const value = values[index - period + 1 + offset];
      if (value == null || !Number.isFinite(value)) {
        ok = false;
        break;
      }
      sumX += offset;
      sumY += value;
      sumXY += offset * value;
      sumXX += offset * offset;
    }
    if (!ok) continue;
    const denominator = period * sumXX - sumX * sumX;
    const slope = denominator !== 0 ? (period * sumXY - sumX * sumY) / denominator : 0;
    const intercept = (sumY - slope * sumX) / period;
    out[index] = { slope, intercept, predicted: slope * (period - 1) + intercept };
  }
  return out;
}

function extractPairSeries(input: MrCointegrationInput): { ok: true; values: number[] } | { ok: false; result: Decline } {
  if (input.pairBars != null) {
    if (!Array.isArray(input.pairBars)) {
      return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_pair_data', ['pairBars']) };
    }
    const values: number[] = [];
    for (const item of input.pairBars) {
      const value = typeof item === 'number' ? item : item?.close;
      if (!positive(value)) {
        return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_pair_data', ['pairBars']) };
      }
      values.push(value);
    }
    return { ok: true, values };
  }
  if (input.pairCloses != null) {
    if (!Array.isArray(input.pairCloses) || input.pairCloses.some((value) => !positive(value))) {
      return { ok: false, result: decline(input, 'INSUFFICIENT_DATA', 'malformed_pair_data', ['pairCloses']) };
    }
    return { ok: true, values: [...input.pairCloses] };
  }
  return { ok: false, result: decline(input, 'NO_SIGNAL', 'missing_pair_series') };
}

/** STRATEGY-071 port: paired-asset cointegration spread z-score, with source regression-residual proxy. */
export function detectMrCointegration(
  input: MrCointegrationInput,
  now = Date.now(),
): MrCointegrationResult {
  validateInput(input);
  if (!Array.isArray(input.bars) || input.bars.length === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  }
  if (input.bars.length < 80) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  if (!validateBars(input.bars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const quote = resolveQuoteMid(input, now);
  if (!quote.ok) return quote.result;

  const closes = input.bars.map((bar) => bar.close);
  const px = closes.at(-1)!;
  const hasPair = input.pairBars != null || input.pairCloses != null;
  let zValue: number | null = null;
  let beta: number | null = null;
  let alpha: number | null = null;
  let proxy: 'paired' | 'regression_residual' = 'paired';
  if (hasPair) {
    const pair = extractPairSeries(input);
    if (!pair.ok) {
      if (pair.result.reason === 'missing_pair_series') {
        // Unreachable when hasPair is true, but keep explicit fallthrough semantics.
        return pair.result;
      }
      return pair.result;
    }
    const paired = pair.values;
    const length = Math.min(closes.length, paired.length);
    if (length < 60) {
      return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['pairBars']);
    }
    const a = closes.slice(-length);
    const b = paired.slice(-length);
    const meanB = b.reduce((sum, value) => sum + value, 0) / length;
    const meanA = a.reduce((sum, value) => sum + value, 0) / length;
    let numerator = 0;
    let denominator = 0;
    for (let index = 0; index < length; index += 1) {
      numerator += (b[index]! - meanB) * (a[index]! - meanA);
      denominator += (b[index]! - meanB) ** 2;
    }
    beta = denominator !== 0 ? numerator / denominator : 0;
    alpha = meanA - beta! * meanB;
    const spread = a.map((value, index) => value - (alpha! + beta! * b[index]!));
    zValue = zScoreArray(spread, 30).at(-1) ?? null;
    if (zValue == null) {
      return decline(input, 'NO_SIGNAL', 'missing_spread_zscore', undefined, { source: SOURCE, paired: true });
    }
    proxy = 'paired';
  } else {
    const regression = linearRegression(closes, 40);
    const residuals = closes
      .map((value, index) => (regression[index]?.predicted != null ? value - regression[index]!.predicted : null))
      .filter((value): value is number => value != null);
    if (residuals.length < 30) {
      return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
    }
    zValue = zScoreArray(residuals, 20).at(-1) ?? null;
    if (zValue == null) {
      return decline(input, 'NO_SIGNAL', 'missing_zscore', undefined, { source: SOURCE, proxy });
    }
    proxy = 'regression_residual';
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (zValue <= -1.5) direction = 'LONG';
  else if (zValue >= 1.5) direction = 'SHORT';
  if (!direction) {
    return decline(
      input,
      'NO_SIGNAL',
      proxy === 'paired' ? 'cointegration_neutral' : 'cointegration_proxy_neutral',
      undefined,
      { source: SOURCE, zscore: zValue, beta, proxy },
    );
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid ?? px;
  const stop = direction === 'LONG' ? entry - atr14 * 1.0 : entry + atr14 * 1.0;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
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
    strength: proxy === 'paired' ? 0.45 : 0.4,
    expectedHoldingPeriod: '1-10d',
    evidence: proxy === 'paired'
      ? { source: SOURCE, zscore: zValue, beta, alpha, paired: true, atr14 }
      : { source: SOURCE, zscore: zValue, proxy, atr14 },
  };
}
