export interface PairsTradingBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface PairsTradingQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface PairsMeanReversionInput {
  instrument: string;
  timeframe: string;
  bars: readonly PairsTradingBar[];
  quote?: PairsTradingQuote | null;
  pairBars?: readonly (PairsTradingBar | number)[] | null;
  pairCloses?: readonly number[] | null;
}

type PairsDecline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mr_pairs';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type PairsMeanReversionResult =
  | PairsDecline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_mr_pairs';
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

export type PairsTradingResult = { direction: 'LONG' | 'SHORT' | null; zScore: number | null };

const ID = 'strat_mr_pairs' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-074.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** STRATEGY-074 ratio-reversion core: latest 30 paired price ratios, threshold ±2. */
export function evaluatePairsTrading(ratios: readonly number[]): PairsTradingResult {
  if (ratios.length < 30) return { direction: null, zScore: null };
  const window = ratios.slice(-30);
  if (window.some((value) => !Number.isFinite(value) || value <= 0)) return { direction: null, zScore: null };
  const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / window.length;
  const deviation = Math.sqrt(variance);
  if (deviation === 0) return { direction: null, zScore: 0 };
  const zScore = (window.at(-1)! - mean) / deviation;
  return { direction: zScore <= -2 ? 'LONG' : zScore >= 2 ? 'SHORT' : null, zScore };
}

function decline(
  input: PairsMeanReversionInput,
  status: PairsDecline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): PairsDecline {
  const result: PairsDecline = {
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

function validateInput(input: PairsMeanReversionInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly PairsTradingBar[]): boolean {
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
  input: PairsMeanReversionInput,
  now: number,
): { ok: true; mid: number } | { ok: false; result: PairsDecline } {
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

function simpleAtr(bars: readonly PairsTradingBar[], period: number): number | null {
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

function zScoreArray(values: readonly number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  for (let index = period - 1; index < values.length; index += 1) {
    const slice = values.slice(index - period + 1, index + 1);
    if (slice.length !== period || slice.some((value) => !Number.isFinite(value))) continue;
    const mean = slice.reduce((sum, value) => sum + value, 0) / period;
    const variance = slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    out[index] = sd > 0 ? (values[index]! - mean) / sd : 0;
  }
  return out;
}

function extractPairSeries(input: PairsMeanReversionInput): { ok: true; values: number[] } | { ok: false; result: PairsDecline } {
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

/** STRATEGY-074 port: paired-ratio z-score reversion with source self-mean proxy fallback. */
export function detectPairsMeanReversion(
  input: PairsMeanReversionInput,
  now = Date.now(),
): PairsMeanReversionResult {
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
  let direction: 'LONG' | 'SHORT' | null = null;
  let strength = 0.45;
  let evidence: Readonly<Record<string, unknown>>;
  if (!hasPair) {
    const window = closes.slice(-30);
    const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
    if (!positive(mean)) {
      return decline(input, 'INSUFFICIENT_DATA', 'missing_ma', ['bars']);
    }
    const deviation = (px - mean) / mean;
    if (deviation <= -0.03) direction = 'LONG';
    else if (deviation >= 0.03) direction = 'SHORT';
    if (!direction) {
      return decline(input, 'NO_SIGNAL', 'pairs_proxy_neutral', undefined, {
        source: SOURCE, deviation, proxy: 'self_mean',
      });
    }
    strength = 0.38;
    evidence = { source: SOURCE, deviation, proxy: 'self_mean' };
  } else {
    const pair = extractPairSeries(input);
    if (!pair.ok) return pair.result;
    const paired = pair.values;
    const length = Math.min(closes.length, paired.length);
    if (length < 60) {
      return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['pairBars']);
    }
    const a = closes.slice(-length);
    const b = paired.slice(-length);
    const ratios = a.map((value, index) => value / b[index]!);
    if (ratios.some((ratio) => !positive(ratio))) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_pair_data', ['pairBars']);
    }
    const result = evaluatePairsTrading(ratios);
    if (result.zScore == null) {
      return decline(input, 'NO_SIGNAL', 'missing_ratio_zscore', undefined, { source: SOURCE });
    }
    direction = result.direction;
    if (!direction) {
      return decline(input, 'NO_SIGNAL', 'pairs_neutral', undefined, { source: SOURCE, zscore: result.zScore });
    }
    evidence = { source: SOURCE, zscore: result.zScore, proxy: 'paired_ratio' };
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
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
    strength,
    expectedHoldingPeriod: '1-10d',
    evidence: { ...evidence, atr14 },
  };
}
