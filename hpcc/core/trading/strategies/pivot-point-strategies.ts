import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface PivotPointInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type DeclineStatus = 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE';
export type PivotPointResult =
  | { status: DeclineStatus; strategyId: 'adv_pivot_point_strategies'; reason: string; instrument: string; timeframe: string }
  | {
      status: 'SIGNAL'; strategyId: 'adv_pivot_point_strategies'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.48;
      qualified: boolean; expectedHoldingPeriod: 'intraday-2d'; assetApplicability: 'UNVERIFIED';
      evidence: { source: 'stratagem:agent/strategies/STRATEGY-008.md'; pivot: number; r1: number; s1: number; close: number; atr14: number };
    };

const ID = 'adv_pivot_point_strategies' as const;
const TIMEFRAMES = new Set(['1d', '1h', '15m', '5m']);
const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const decline = (input: PivotPointInput, status: DeclineStatus, reason: string): PivotPointResult => ({
  status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

function validBars(bars: readonly MarketBar[]): boolean {
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    if (!Number.isFinite(bar.timestamp) || !positive(bar.high) || !positive(bar.low) || !positive(bar.close) ||
        !Number.isFinite(bar.volume) || bar.volume < 0 || bar.high < bar.low || bar.close < bar.low || bar.close > bar.high) return false;
    if (index > 0 && bar.timestamp <= bars[index - 1].timestamp) return false;
  }
  return true;
}

/** Source-defined STRATEGY-008 detector. Signals are not execution authorization. */
export function detectPivotPointStrategies(input: PivotPointInput, now = Date.now()): PivotPointResult {
  if (!input || typeof input.instrument !== 'string' || !input.instrument.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() || !Array.isArray(input.bars) || !input.quote) {
    throw new Error('invalid pivot-point input');
  }
  if (!TIMEFRAMES.has(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (!Number.isFinite(now) || !Number.isFinite(input.quote.observedAt) || !Number.isFinite(input.quote.maxAge) ||
      input.quote.maxAge < 0 || now < input.quote.observedAt || now - input.quote.observedAt > input.quote.maxAge) {
    return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  }
  if (!positive(input.quote.bid) || !positive(input.quote.ask) || input.quote.ask < input.quote.bid || !validBars(input.bars)) {
    return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  }

  const previousBar = input.bars.at(-2)!;
  const close = input.bars.at(-1)!.close;
  const pivot = (previousBar.high + previousBar.low + previousBar.close) / 3;
  const r1 = 2 * pivot - previousBar.low;
  const s1 = 2 * pivot - previousBar.high;
  const direction = close > pivot && close < r1 ? 'LONG' : close < pivot && close > s1 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_pivot_zone_signal');

  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (input.quote.bid + input.quote.ask) / 2 || close;
  const stop = direction === 'LONG' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  const target = direction === 'LONG' ? entry + atr14 * 1.2 : entry - atr14 * 1.2;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.48, qualified: target !== entry,
    expectedHoldingPeriod: 'intraday-2d', assetApplicability: 'UNVERIFIED',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-008.md', pivot, r1, s1, close, atr14 },
  };
}
