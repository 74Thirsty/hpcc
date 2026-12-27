export interface BreakoutSrBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface BreakoutSrQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface BreakoutSrInput {
  instrument: string;
  timeframe: string;
  bars: readonly BreakoutSrBar[];
  quote?: BreakoutSrQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_sr';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type BreakoutSrResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_breakout_sr';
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

const ID = 'strat_breakout_sr' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-063.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: BreakoutSrInput,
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

function validateInput(input: BreakoutSrInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly BreakoutSrBar[]): boolean {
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
  input: BreakoutSrInput,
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

function simpleAtr(bars: readonly BreakoutSrBar[], period: number): number | null {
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

interface SupportResistanceLevel {
  price: number;
  touches: number;
  type: 'support' | 'resistance' | 'mixed';
}

interface SupportResistanceAnalysis {
  levels: SupportResistanceLevel[];
  supports: number[];
  resistances: number[];
  allSupports: number[];
  allResistances: number[];
  brokenResistancesBelowClose: number[];
  brokenSupportsAboveClose: number[];
  semantics: Readonly<Record<string, string>>;
}

function supportResistance(
  bars: readonly BreakoutSrBar[],
  options: { lookback: number; excludeLast?: boolean; tolerancePct?: number },
): SupportResistanceAnalysis {
  const lookback = options.lookback;
  const tolerancePct = options.tolerancePct ?? 0.002;
  const excludeLast = options.excludeLast === true;
  const sourceBars = excludeLast ? bars.slice(0, -1) : bars;
  const slice = sourceBars.slice(-lookback);
  const close = (excludeLast ? bars.at(-1)?.close : slice.at(-1)?.close) ?? null;
  const semantics: Readonly<Record<string, string>> = {
    supports: 'support/mixed levels at or below close',
    resistances: 'resistance/mixed levels at or above close',
    allSupports: 'all support/mixed historical levels in lookback',
    allResistances: 'all resistance/mixed historical levels in lookback',
    brokenResistancesBelowClose: 'resistance/mixed levels below close (potential breakout retest levels)',
    brokenSupportsAboveClose: 'support/mixed levels above close (potential breakdown retest levels)',
  };
  if (slice.length < 3) {
    return {
      levels: [], supports: [], resistances: [], allSupports: [], allResistances: [],
      brokenResistancesBelowClose: [], brokenSupportsAboveClose: [], semantics,
    };
  }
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
  const levels: SupportResistanceLevel[] = clustered.map((cluster) => ({
    price: cluster.price,
    touches: cluster.count,
    type: cluster.types.has('support') && cluster.types.has('resistance')
      ? 'mixed'
      : cluster.types.has('support') ? 'support' : 'resistance',
  }));
  const isSupport = (level: SupportResistanceLevel): boolean => level.type !== 'resistance';
  const isResistance = (level: SupportResistanceLevel): boolean => level.type !== 'support';
  const allSupports = levels.filter(isSupport).map((level) => level.price).sort((a, b) => b - a);
  const allResistances = levels.filter(isResistance).map((level) => level.price).sort((a, b) => a - b);
  const supports = allSupports.filter((price) => close == null || price <= close);
  const resistances = allResistances.filter((price) => close == null || price >= close);
  const brokenResistancesBelowClose = allResistances.filter((price) => close != null && price < close).sort((a, b) => b - a);
  const brokenSupportsAboveClose = allSupports.filter((price) => close != null && price > close).sort((a, b) => a - b);
  return { levels, supports, resistances, allSupports, allResistances, brokenResistancesBelowClose, brokenSupportsAboveClose, semantics };
}

/** STRATEGY-063 port: break of clustered historical pivots (no look-ahead) with ATR(14) exits. */
export function detectBreakoutSr(
  input: BreakoutSrInput,
  now = Date.now(),
): BreakoutSrResult {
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
  const px = closes.at(-1);
  const ppx = closes.at(-2);
  if (px == null || ppx == null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_close', ['bars']);
  }
  const sr = supportResistance(input.bars, { lookback: 40, excludeLast: true });
  if (sr.levels.length === 0) {
    return decline(input, 'NO_SIGNAL', 'no_pivots_detected', undefined, { source: SOURCE, levels: sr.levels.length });
  }
  const resistance = sr.allResistances.find((level) => ppx <= level * 1.001 && px > level * 1.0005) ?? null;
  const support = sr.allSupports.find((level) => ppx >= level * 0.999 && px < level * 0.9995) ?? null;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (resistance != null) direction = 'LONG';
  else if (support != null) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_sr_breakout', undefined, {
      source: SOURCE, resistance, support, px, ppx, levels: sr.levels.length,
    });
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 1.2 : entry + atr14 * 1.2;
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
    strength: 0.55,
    expectedHoldingPeriod: '1-5d',
    evidence: {
      source: SOURCE,
      resistance,
      support,
      px,
      ppx,
      levels: sr.levels,
      brokenResistancesBelowClose: sr.brokenResistancesBelowClose,
      brokenSupportsAboveClose: sr.brokenSupportsAboveClose,
      semantics: sr.semantics,
      atr14,
    },
  };
}
