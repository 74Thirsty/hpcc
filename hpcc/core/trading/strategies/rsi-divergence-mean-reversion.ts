import { averageTrueRange } from '../indicators.ts';

export interface RsiDivergenceMeanReversionBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface RsiDivergenceMeanReversionQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface RsiDivergenceMeanReversionInput {
  instrument: string;
  timeframe: string;
  bars: readonly RsiDivergenceMeanReversionBar[];
  quote?: RsiDivergenceMeanReversionQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_mr_rsi_div';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type RsiDivergenceMeanReversionResult = Decline | {
  status: 'SIGNAL'; strategyId: 'strat_mr_rsi_div'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5; expectedHoldingPeriod: '1-5d';
  evidence: {
    source: 'stratagem:agent/strategies/STRATEGY-075.md';
    c1: number; c3: number; r1: number; r3: number; proxy: '3_point'; atr14: number;
  };
};
const ID = 'strat_mr_rsi_div' as const;
const VERSION = '1.0.0' as const;
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const decline = (
  input: RsiDivergenceMeanReversionInput,
  status: Decline['status'],
  reason: string,
  missingData?: readonly string[],
  evidence?: Readonly<Record<string, unknown>>,
): Decline => {
  const result: Decline = {
    status, strategyId: ID, strategyVersion: VERSION,
    instrument: typeof input?.instrument === 'string' ? input.instrument : '',
    timeframe: typeof input?.timeframe === 'string' ? input.timeframe : '',
    reason,
  };
  if (missingData) return { ...result, missingData };
  if (evidence) return { ...result, evidence };
  return result;
};

function rsi(values: readonly number[], period = 14): Array<number | null> {
  const output: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period + 1) return output;
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const delta = values[index]! - values[index - 1]!;
    if (!Number.isFinite(delta)) continue;
    if (delta >= 0) gains += delta; else losses += Math.abs(delta);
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

function validateBars(bars: readonly RsiDivergenceMeanReversionBar[]): boolean {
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

/** Source-port of STRATEGY-075's explicitly labeled three-point divergence proxy. */
export function detectRsiDivergenceMeanReversion(input: RsiDivergenceMeanReversionInput, now = Date.now()): RsiDivergenceMeanReversionResult {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) throw new Error('invalid strategy input');
  if (!Array.isArray(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'required_bars', ['bars']);
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'required_bars', ['bars']);
  const quote = input.quote;
  if (!quote || typeof quote !== 'object') return decline(input, 'INSUFFICIENT_DATA', 'missing_quote', ['quote']);
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge! < 0 || now < quote.observedAt! || now - quote.observedAt! > quote.maxAge!) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote', ['fresh_quote']);
  }
  const hasBidAsk = quote.bid != null || quote.ask != null;
  let mid: number | null = null;
  if (hasBidAsk) {
    if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid) {
      return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote.bid', 'quote.ask']);
    }
    mid = (quote.bid + quote.ask) / 2;
  } else if (positive(quote.mid)) {
    mid = quote.mid;
  } else {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['quote.mid']);
  }
  if (!validateBars(input.bars)) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  const closes = input.bars.map((bar) => bar.close);
  const values = rsi(closes, 14);
  if (closes.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  const c1 = closes.at(-1)!;
  const c3 = closes.at(-10)!;
  const r1 = values.at(-1);
  const r3 = values.at(-10);
  if (r1 == null || r3 == null) return decline(input, 'NO_SIGNAL', 'missing_rsi', undefined, { source: 'stratagem:agent/strategies/STRATEGY-075.md' });
  let direction: 'LONG' | 'SHORT' | null = null;
  if (c1 <= c3 && r1 >= r3 && !(c1 === c3 && r1 === r3)) direction = 'LONG';
  if (c1 >= c3 && r1 <= r3 && !(c1 === c3 && r1 === r3)) direction = 'SHORT';
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_divergence', undefined, { source: 'stratagem:agent/strategies/STRATEGY-075.md' });
  const entry = mid || c1;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.8 : entry - atr14 * 1.8;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: VERSION, instrument: input.instrument, timeframe: input.timeframe, direction, entry, stop, target, strength: 0.5, expectedHoldingPeriod: '1-5d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-075.md', c1, c3, r1, r3, proxy: '3_point', atr14 } };
}
