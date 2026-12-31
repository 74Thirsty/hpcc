export interface BreakoutVolumeConfirmedBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface BreakoutVolumeConfirmedQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface BreakoutVolumeConfirmedInput {
  instrument: string;
  timeframe: string;
  bars: readonly BreakoutVolumeConfirmedBar[];
  quote?: BreakoutVolumeConfirmedQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_volume_confirmed';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type BreakoutVolumeConfirmedResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_breakout_volume_confirmed';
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

const ID = 'strat_breakout_volume_confirmed' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-066.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: BreakoutVolumeConfirmedInput,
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

function validateInput(input: BreakoutVolumeConfirmedInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly BreakoutVolumeConfirmedBar[]): boolean {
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
  input: BreakoutVolumeConfirmedInput,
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

function simpleAtr(bars: readonly BreakoutVolumeConfirmedBar[], period: number): number | null {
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

function relativeVolume(bars: readonly BreakoutVolumeConfirmedBar[], lookback: number): number | null {
  if (bars.length < lookback + 1) return null;
  const previousBars = bars.slice(-lookback - 1, -1);
  const currentVolume = bars.at(-1)?.volume;
  if (previousBars.some((bar) => bar.volume == null || !Number.isFinite(bar.volume) || bar.volume < 0) ||
      currentVolume == null || !Number.isFinite(currentVolume) || currentVolume < 0) return null;
  const previousVolumes = previousBars.map((bar) => bar.volume!);
  const average = previousVolumes.reduce((sum, volume) => sum + volume, 0) / lookback;
  return average > 0 ? currentVolume / average : null;
}

/** STRATEGY-066 port: 20-bar high/low breakout requiring relative volume >= 1.2. */
export function detectBreakoutVolumeConfirmed(
  input: BreakoutVolumeConfirmedInput,
  now = Date.now(),
): BreakoutVolumeConfirmedResult {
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
  const previousBars = input.bars.slice(-21, -1);
  if (px == null || !positive(px) || previousBars.length < 20) {
    return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars', ['bars']);
  }
  const recentWindow = input.bars.slice(-21);
  if (recentWindow.some((bar) => bar.volume == null || !Number.isFinite(bar.volume) || bar.volume < 0)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_volume', ['volume']);
  }
  const hh = Math.max(...previousBars.map((bar) => bar.high));
  const ll = Math.min(...previousBars.map((bar) => bar.low));
  const rv = relativeVolume(input.bars, 20);
  if (rv == null || !Number.isFinite(rv)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_relative_volume', ['volume']);
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (px > hh && rv >= 1.2) direction = 'LONG';
  if (px < ll && rv >= 1.2) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_volume_confirmed_breakout', undefined, {
      source: SOURCE, px, hh, ll, relativeVolume: rv,
    });
  }
  const atr14 = simpleAtr(input.bars, 14);
  if (atr14 == null || !positive(atr14)) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_atr', ['atr14']);
  }
  const entry = quote.mid;
  const stop = direction === 'LONG' ? entry - atr14 * 1.2 : entry + atr14 * 1.2;
  const target = direction === 'LONG' ? entry + atr14 * 2.2 : entry - atr14 * 2.2;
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
    expectedHoldingPeriod: '1-5d',
    evidence: { source: SOURCE, px, hh, ll, relativeVolume: rv, atr14 },
  };
}
