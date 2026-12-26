import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface AdaptiveInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  quote: Quote;
}
export type AdaptiveResult =
  | { status: 'NO_SIGNAL'; strategyId: 'adv_adaptive_moving_averages'; reason: string; instrument: string; timeframe: string }
  | { status: 'INSUFFICIENT_DATA'; strategyId: 'adv_adaptive_moving_averages'; reason: string; instrument: string; timeframe: string }
  | { status: 'INAPPLICABLE'; strategyId: 'adv_adaptive_moving_averages'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_adaptive_moving_averages'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: 0.53; qualified: boolean; expectedHoldingPeriod: '2-10d';
      assetApplicability: 'UNVERIFIED'; evidence: {
        source: 'stratagem:agent/strategies/STRATEGY-001.md'; close: number; kama: number;
        previousKama: number; atr14: number; quoteAgeMs: number;
      };
    };

const ID = 'adv_adaptive_moving_averages' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const noSignal = (input: AdaptiveInput, status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE', reason: string): AdaptiveResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

function kama(values: readonly number[], erPeriod = 10, fast = 2, slow = 30): Array<number | null> {
  const result: Array<number | null> = Array(values.length).fill(null);
  const fastSC = 2 / (fast + 1);
  const slowSC = 2 / (slow + 1);
  let previous: number | null = null;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (index < erPeriod) {
      if (index === erPeriod - 1) {
        previous = values.slice(0, erPeriod).reduce((sum, item) => sum + item, 0) / erPeriod;
        result[index] = previous;
      }
      continue;
    }
    const change = Math.abs(value - values[index - erPeriod]);
    let volatility = 0;
    for (let current = index - erPeriod + 1; current <= index; current += 1) {
      volatility += Math.abs(values[current] - values[current - 1]);
    }
    const efficiency = volatility > 0 ? change / volatility : 0;
    const smoothing = (efficiency * (fastSC - slowSC) + slowSC) ** 2;
    previous = previous === null ? value : previous + smoothing * (value - previous);
    result[index] = previous;
  }
  return result;
}

function atr14(bars: readonly MarketBar[]): number | null {
  if (bars.length < 15) return null;
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index];
    const previousClose = bars[index - 1].close;
    ranges.push(Math.max(current.high - current.low, Math.abs(current.high - previousClose), Math.abs(current.low - previousClose)));
  }
  const recent = ranges.slice(-14);
  return recent.length === 14 ? recent.reduce((sum, value) => sum + value, 0) / 14 : null;
}

/** Source-defined STRATEGY-001 technical detector. Signals are not risk or execution approval. */
export function detectAdaptiveMovingAverages(input: AdaptiveInput, now = Date.now()): AdaptiveResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid adaptive moving averages input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return noSignal(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 60) return noSignal(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) || quote.maxAge < 0 ||
      now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
    return noSignal(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low)) {
    return noSignal(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const closes = input.bars.map((bar) => bar.close);
  const adaptive = kama(closes, 10, 2, 30);
  const currentKama = adaptive.at(-1);
  const previousKama = adaptive.at(-2);
  const close = closes.at(-1)!;
  if (currentKama === null || currentKama === undefined || previousKama === null || previousKama === undefined) {
    return noSignal(input, 'INSUFFICIENT_DATA', 'missing_kama');
  }
  let direction: 'LONG' | 'SHORT' | null = null;
  if (close > currentKama && currentKama > previousKama) direction = 'LONG';
  if (close < currentKama && currentKama < previousKama) direction = 'SHORT';
  if (!direction) return noSignal(input, 'NO_SIGNAL', 'no_kama_alignment');
  const entry = (quote.bid + quote.ask) / 2 || close;
  const atr = atr14(input.bars);
  if (atr === null || !positive(atr)) return noSignal(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr * 1.2 : entry + atr * 1.2;
  const target = direction === 'LONG' ? entry + atr * 2 : entry - atr * 2;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.53,
    qualified: Math.abs(target - entry) > 0, expectedHoldingPeriod: '2-10d',
    assetApplicability: 'UNVERIFIED',
    evidence: {
      source: 'stratagem:agent/strategies/STRATEGY-001.md', close, kama: currentKama,
      previousKama, atr14: atr, quoteAgeMs: now - quote.observedAt,
    },
  };
}
