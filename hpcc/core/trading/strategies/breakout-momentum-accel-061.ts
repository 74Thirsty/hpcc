export interface BreakoutMomentumAccelBar {
  timestamp?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  open?: number;
}

export interface BreakoutMomentumAccelQuote {
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface BreakoutMomentumAccelInput {
  instrument: string;
  timeframe: string;
  bars: readonly BreakoutMomentumAccelBar[];
  quote?: BreakoutMomentumAccelQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'strat_breakout_momentum_accel';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type BreakoutMomentumAccelResult =
  | Decline
  | {
      status: 'SIGNAL';
      strategyId: 'strat_breakout_momentum_accel';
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

const ID = 'strat_breakout_momentum_accel' as const;
const VERSION = '1.0.0' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-061.md';
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function decline(
  input: BreakoutMomentumAccelInput,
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

function validateInput(input: BreakoutMomentumAccelInput): void {
  if (!input || typeof input !== 'object' || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim()) {
    throw new Error('invalid strategy input');
  }
}

function validateBars(bars: readonly BreakoutMomentumAccelBar[]): boolean {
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
  input: BreakoutMomentumAccelInput,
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

function simpleAtr(bars: readonly BreakoutMomentumAccelBar[], period: number): number | null {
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

function roc(values: readonly number[], period: number): Array<number | null> {
  return values.map((value, index) => {
    if (index < period) return null;
    const prior = values[index - period]!;
    if (!Number.isFinite(prior) || !Number.isFinite(value) || prior === 0) return null;
    return ((value - prior) / prior) * 100;
  });
}

/** STRATEGY-061 port: ROC(5) acceleration breakout with ATR(14) stops and targets. */
export function detectBreakoutMomentumAccel(
  input: BreakoutMomentumAccelInput,
  now = Date.now(),
): BreakoutMomentumAccelResult {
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
  const px = closes.at(-1)!;
  const rocValues = roc(closes, 5);
  const r1 = rocValues.at(-1);
  const r2 = rocValues.at(-2);
  const r3 = rocValues.at(-3);
  if (r1 == null || r2 == null || r3 == null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_roc', ['bars']);
  }
  const accelUp = r1 > r2 && r2 > r3 && r1 > 0.5;
  const accelDown = r1 < r2 && r2 < r3 && r1 < -0.5;
  let direction: 'LONG' | 'SHORT' | null = null;
  if (accelUp) direction = 'LONG';
  if (accelDown) direction = 'SHORT';
  if (!direction) {
    return decline(input, 'NO_SIGNAL', 'no_momentum_acceleration', undefined, { source: SOURCE, r1, r2, r3 });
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
    strength: 0.55,
    expectedHoldingPeriod: '1-5d',
    evidence: { source: SOURCE, roc5: r1, prev: r2, prev2: r3, atr14, close: px },
  };
}
