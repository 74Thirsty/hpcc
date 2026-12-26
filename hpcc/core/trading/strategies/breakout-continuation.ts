import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface BreakoutInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
export type BreakoutResult =
  | { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'adv_breakout_continuation'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_breakout_continuation'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG'; entry: number; stop: number; target: number; strength: 0.55;
      qualified: boolean; expectedHoldingPeriod: '2-10d'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-002.md'; breakoutLevel: number; recentPullback: number; close: number; atr14: number };
    };

const ID = 'adv_breakout_continuation' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: BreakoutInput, status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE', reason: string): BreakoutResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

function averageTrueRange(bars: readonly MarketBar[]): number | null {
  const ranges: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const bar = bars[i];
    const priorClose = bars[i - 1].close;
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - priorClose), Math.abs(bar.low - priorClose)));
  }
  const recent = ranges.slice(-14);
  return recent.length === 14 ? recent.reduce((sum, value) => sum + value, 0) / 14 : null;
}

/** Source-defined STRATEGY-002 continuation detector; output is not execution authorization. */
export function detectBreakoutContinuation(input: BreakoutInput, now = Date.now()): BreakoutResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid breakout continuation input');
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
  const closes = input.bars.map((bar) => bar.close);
  const breakoutWindow = closes.slice(-30, -5);
  const recentPullback = Math.min(...closes.slice(-5));
  const close = closes.at(-1)!;
  if (breakoutWindow.length < 25) return decline(input, 'INSUFFICIENT_DATA', 'breakout_window');
  const breakoutLevel = Math.max(...breakoutWindow);
  const broke = closes.slice(-6, -1).some((value) => value > breakoutLevel);
  if (!broke) return decline(input, 'NO_SIGNAL', 'no_prior_breakout');
  if (!(recentPullback > breakoutLevel * 0.995 && close > breakoutLevel)) {
    return decline(input, 'NO_SIGNAL', 'no_retest_hold');
  }
  const atr = averageTrueRange(input.bars);
  if (atr === null || !positive(atr)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = entry - atr * 1.2;
  const target = entry + atr * 2.2;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction: 'LONG', entry, stop, target, strength: 0.55,
    qualified: target > entry, expectedHoldingPeriod: '2-10d', assetApplicability: 'UNVERIFIED',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-002.md', breakoutLevel, recentPullback, close, atr14: atr },
  };
}
