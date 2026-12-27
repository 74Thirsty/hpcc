export interface ScalpSrBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface ScalpSrQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface ScalpSrInput {
  instrument: string;
  timeframe: string;
  bars: readonly ScalpSrBar[];
  quote?: ScalpSrQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_scalp_sr';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type ScalpSrResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_scalp_sr';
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

const ID = 'strat_scalp_sr' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-085.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: ScalpSrInput,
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

function validateInput(input: ScalpSrInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly ScalpSrBar[]): boolean {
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
  input: ScalpSrInput,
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

function simpleAtr(bars: readonly ScalpSrBar[], period: number): number | null {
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

interface ScalpSrLevel {
  price: number;
  touches: number;
  type: 'support' | 'resistance' | 'mixed';
}

interface ScalpSrAnalysis {
  levels: ScalpSrLevel[];
  allSupports: number[];
  allResistances: number[];
  semantics: Readonly<Record<string, string>>;
}

function supportResistance(
  bars: readonly ScalpSrBar[],
  options: { lookback: number; excludeLast?: boolean; tolerancePct?: number },
): ScalpSrAnalysis {
  const lookback = options.lookback;
  const tolerancePct = options.tolerancePct ?? 0.002;
  const excludeLast = options.excludeLast === true;
  const sourceBars = excludeLast ? bars.slice(0, -1) : bars;
  const slice = sourceBars.slice(-lookback);
  const semantics: Readonly<Record<string, string>> = {
    supports: 'support/mixed levels at or below close',
    resistances: 'resistance/mixed levels at or above close',
    allSupports: 'all support/mixed historical levels in lookback',
    allResistances: 'all resistance/mixed historical levels in lookback',
    brokenResistancesBelowClose: 'resistance/mixed levels below close (potential breakout retest levels)',
    brokenSupportsAboveClose: 'support/mixed levels above close (potential breakdown retest levels)',
  };
  if (slice.length < 3) return { levels: [], allSupports: [], allResistances: [], semantics };
  const rawLevels: Array<{ type: 'support' | 'resistance'; price: number }> = [];
  for (let index = 1; index < slice.length - 1; index += 1) {
    const bar = slice[index]!;
    const previousBar = slice[index - 1]!;
    const nextBar = slice[index + 1]!;
    const high = bar.high;
    const low = bar.low;
    const previousHigh = previousBar.high;
    const nextHigh = nextBar.high;
    const previousLow = previousBar.low;
    const nextLow = nextBar.low;
    if (![high, low, previousHigh, nextHigh, previousLow, nextLow].every(Number.isFinite)) continue;
    if (high >= previousHigh && high >= nextHigh) rawLevels.push({ type: 'resistance', price: high });
    if (low <= previousLow && low <= nextLow) rawLevels.push({ type: 'support', price: low });
  }
  const clustered: Array<{ price: number; count: number; types: Set<'support' | 'resistance'> }> = [];
  for (const level of rawLevels.sort((a, b) => a.price - b.price)) {
    const lastLevel = clustered.at(-1);
    if (lastLevel && Math.abs(level.price - lastLevel.price) / Math.max(1e-9, lastLevel.price) <= tolerancePct) {
      lastLevel.price = (lastLevel.price * lastLevel.count + level.price) / (lastLevel.count + 1);
      lastLevel.count += 1;
      lastLevel.types.add(level.type);
    } else {
      clustered.push({ price: level.price, count: 1, types: new Set([level.type]) });
    }
  }
  const levels: ScalpSrLevel[] = clustered.map((cluster) => ({
    price: cluster.price,
    touches: cluster.count,
    type: cluster.types.has('support') && cluster.types.has('resistance')
      ? 'mixed'
      : cluster.types.has('support') ? 'support' : 'resistance',
  }));
  const allSupports = levels.filter((level) => level.type !== 'resistance').map((level) => level.price).sort((a, b) => b - a);
  const allResistances = levels.filter((level) => level.type !== 'support').map((level) => level.price).sort((a, b) => a - b);
  return { levels, allSupports, allResistances, semantics };
}

/** STRATEGY-085 port: proximity scalp to nearest historical support/resistance pivot (0.3% tolerance). */
export function detectScalpSr(
  input: ScalpSrInput,
  now = Date.now(),
): ScalpSrResult {
  validateInput(input);
  if (!Array.isArray(input.bars) || input.bars.length === 0) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_bars', ['bars']);
  }
  if (input.bars.length < 50) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  if (!validateBars(input.bars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data', ['bars']);
  }
  const quote = resolveQuoteMid(input, now);
  if (!quote.ok) return quote.result;

  const px = input.bars.at(-1)?.close;
  if (px == null || !positive(px)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_close', ['bars']);
  }
  const sr = supportResistance(input.bars, { lookback: 30, excludeLast: true });
  if (sr.levels.length === 0) {
    return decline(input, 'NO_SIGNAL', 'no_pivots_detected', undefined, { source: SOURCE });
  }
  const nearSupport = sr.allSupports[0] != null && Math.abs(px - sr.allSupports[0]) / Math.max(1e-9, px) < 0.003;
  const nearResistance = sr.allResistances[0] != null && Math.abs(px - sr.allResistances[0]) / Math.max(1e-9, px) < 0.003;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (nearSupport) direction = 'LONG';
  if (nearResistance) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'not_near_sr', undefined, {
      source: SOURCE,
      supports: sr.allSupports.slice(0, 3),
      resistances: sr.allResistances.slice(0, 3),
      px,
    });
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 0.7 : entry + atr14 * 0.7;
  const target = direction === 'LONG' ? entry + atr14 * 1.0 : entry - atr14 * 1.0;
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
    expectedHoldingPeriod: '5-45m',
    evidence: {
      source: SOURCE,
      supports: sr.allSupports.slice(0, 3),
      resistances: sr.allResistances.slice(0, 3),
      px,
      semantics: sr.semantics,
      atr14,
      nearSupport,
      nearResistance,
    },
  };
}
