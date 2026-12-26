import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface FibonacciInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}

type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type FibonacciResult =
  | { status: DeclineStatus; strategyId: 'adv_fibonacci_retracement'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_fibonacci_retracement'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: 0.4; qualified: boolean; expectedHoldingPeriod: '5-30d'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-005.md'; high: number; low: number; nearLevel: number; close: number; atr14: number };
    };

const ID = 'adv_fibonacci_retracement' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: FibonacciInput, status: DeclineStatus, reason: string): FibonacciResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

function averageTrueRange(bars: readonly MarketBar[]): number | null {
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index];
    const priorClose = bars[index - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - priorClose), Math.abs(bar.low - priorClose)));
  }
  const recent = ranges.slice(-14);
  return recent.length === 14 ? recent.reduce((sum, value) => sum + value, 0) / 14 : null;
}

/** Implements the documented 60-close retracement heuristic; applicability remains unverified. */
export function detectFibonacciRetracement(input: FibonacciInput, now = Date.now()): FibonacciResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid Fibonacci input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) ||
      input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const bars = input.bars.slice(-60);
  const closes = bars.map((bar) => bar.close);
  const high = Math.max(...closes);
  const low = Math.min(...closes);
  const range = high - low;
  if (!positive(range)) return decline(input, 'NO_SIGNAL', 'missing_range');
  const levels = [0.382, 0.5, 0.618].map((ratio) => high - range * ratio);
  const close = closes.at(-1)!;
  const nearest = levels.reduce((best, level) => Math.abs(close - level) < Math.abs(close - best) ? level : best);
  if (Math.abs(close - nearest) / close >= 0.02) return decline(input, 'NO_SIGNAL', 'not_near_fib_level');
  const prior = closes.at(-20)!;
  const direction = close > prior ? 'LONG' : 'SHORT';
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const atr = averageTrueRange(bars);
  if (atr === null || !positive(atr)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr * 1.1 : entry + atr * 1.1;
  const target = direction === 'LONG' ? entry + atr * 2 : entry - atr * 2;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.4, qualified: target !== entry,
    expectedHoldingPeriod: '5-30d', assetApplicability: 'UNVERIFIED',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-005.md', high, low, nearLevel: nearest, close, atr14: atr },
  };
}
