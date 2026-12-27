import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface TurtleInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type TurtleResult =
  | { status: DeclineStatus; strategyId: 'adv_turtle_trading'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_turtle_trading'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
      strength: 0.55; qualified: boolean; expectedHoldingPeriod: '10-40d'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-010.md'; close: number; entryUpper: number; entryLower: number; exitUpper: number; exitLower: number; atr20: number };
    };

const ID = 'adv_turtle_trading' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: TurtleInput, status: DeclineStatus, reason: string): TurtleResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});
function donchian(bars: readonly MarketBar[], period: number): { upper: number | null; lower: number | null } {
  const recent = bars.slice(-period);
  if (recent.length !== period) return { upper: null, lower: null };
  return { upper: Math.max(...recent.map((bar) => bar.high)), lower: Math.min(...recent.map((bar) => bar.low)) };
}

/** Source-defined STRATEGY-010 Donchian breakout; signal is not risk or execution approval. */
export function detectTurtleTrading(input: TurtleInput, now = Date.now()): TurtleResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid Turtle Trading input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 60) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  const quote = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(quote.observedAt) || !Number.isFinite(quote.maxAge) ||
      quote.maxAge < 0 || now < quote.observedAt || now - quote.observedAt > quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(quote.bid) || !positive(quote.ask) || quote.ask < quote.bid ||
      input.bars.some((bar, index) => !Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) ||
        !positive(bar.close) || !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low ||
        (index > 0 && bar.timestamp <= input.bars[index - 1].timestamp))) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }
  const prior = input.bars.slice(0, -1);
  const entryChannel = donchian(prior, 20);
  const exitChannel = donchian(prior, 10);
  const close = input.bars.at(-1)!.close;
  if (entryChannel.upper === null || entryChannel.lower === null || exitChannel.upper === null || exitChannel.lower === null) {
    return decline(input, 'INSUFFICIENT_DATA', 'missing_donchian');
  }
  const direction = close > entryChannel.upper ? 'LONG' : close < entryChannel.lower ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_turtle_breakout');
  const entry = (quote.bid + quote.ask) / 2 || close;
  const atr20 = averageTrueRange(input.bars, 20);
  if (atr20 === null || !positive(atr20)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const stop = direction === 'LONG' ? entry - atr20 * 2 : entry + atr20 * 2;
  const target = direction === 'LONG' ? entry + atr20 * 4 : entry - atr20 * 4;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.55,
    qualified: target !== entry, expectedHoldingPeriod: '10-40d', assetApplicability: 'UNVERIFIED',
    evidence: {
      source: 'stratagem:agent/strategies/STRATEGY-010.md', close,
      entryUpper: entryChannel.upper, entryLower: entryChannel.lower,
      exitUpper: exitChannel.upper, exitLower: exitChannel.lower, atr20,
    },
  };
}
