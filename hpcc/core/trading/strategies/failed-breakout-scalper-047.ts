export interface FailedBreakoutBar { h?: number; high?: number; l?: number; low?: number; c?: number; close?: number }
export interface FailedBreakoutInput {
  bars: readonly FailedBreakoutBar[];
  instrument: string;
  timeframe: string;
  quoteQuality: { ask?: number; bid?: number };
}
export type FailedBreakoutResult =
  | { status: 'NO_SIGNAL'; strategyId: 'scalp_failed_breakout'; reason: 'insufficient_bars' | 'missing_features' | 'no_failed_breakout'; instrument: string; timeframe: string }
  | { status: 'SIGNAL'; strategyId: 'scalp_failed_breakout'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; signal_direction: 'LONG' | 'SHORT'; signal_strength: 0.55; entry_condition: string; proposed_entry: number; stop_or_invalidation: number; target: number; expected_holding_period: '10-60m'; required_capital: number; expected_quantity: 1; expected_gross_return: number; supporting_evidence: readonly [{ rangeHigh: number; rangeLow: number; prevHigh: number; prevLow: number; last: number; atr14: number }] };

const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const noSignal = (input: FailedBreakoutInput, reason: 'insufficient_bars' | 'missing_features' | 'no_failed_breakout'): FailedBreakoutResult => ({
  status: 'NO_SIGNAL', strategyId: 'scalp_failed_breakout', reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Source-ported STRATEGY-047 detector; signal output does not authorize execution. */
export function detectFailedBreakoutScalper(input: FailedBreakoutInput): FailedBreakoutResult {
  const bars = input.bars;
  if (bars.length < 25) return noSignal(input, 'insufficient_bars');
  const look = bars.slice(-20, -1);
  const highs = look.map((bar) => numberOrNull(bar.h ?? bar.high)).filter((value): value is number => value !== null);
  const lows = look.map((bar) => numberOrNull(bar.l ?? bar.low)).filter((value): value is number => value !== null);
  const rangeHigh = highs.length ? Math.max(...highs) : null;
  const rangeLow = lows.length ? Math.min(...lows) : null;
  const lastBar = bars[bars.length - 1];
  const previousBar = bars[bars.length - 2];
  const last = numberOrNull(lastBar.c ?? lastBar.close);
  const prevHigh = numberOrNull(previousBar.h ?? previousBar.high);
  const prevLow = numberOrNull(previousBar.l ?? previousBar.low);
  const ranges: number[] = [];
  for (let i = 1; i < bars.length; i += 1) {
    const high = numberOrNull(bars[i].h ?? bars[i].high);
    const low = numberOrNull(bars[i].l ?? bars[i].low);
    const priorClose = numberOrNull(bars[i - 1].c ?? bars[i - 1].close);
    if (high === null || low === null || priorClose === null) continue;
    ranges.push(Math.max(high - low, Math.abs(high - priorClose), Math.abs(low - priorClose)));
  }
  if (ranges.length < 14) return noSignal(input, 'missing_features');
  const atr14 = ranges.slice(-14).reduce((sum, value) => sum + value, 0) / 14;
  if ([rangeHigh, rangeLow, last, prevHigh, prevLow, atr14].some((value) => value === null)) return noSignal(input, 'missing_features');
  const failedUp = prevHigh! >= rangeHigh! && last! <= rangeHigh!;
  const failedDown = prevLow! <= rangeLow! && last! >= rangeLow!;
  if (!failedUp && !failedDown) return noSignal(input, 'no_failed_breakout');
  const direction = failedUp ? 'SHORT' : 'LONG';
  const quotePrice = direction === 'LONG' ? input.quoteQuality.ask : input.quoteQuality.bid;
  const entry = numberOrNull(quotePrice) ?? last!;
  const stop = direction === 'SHORT' ? prevHigh! + atr14 * 0.2 : prevLow! - atr14 * 0.2;
  const target = direction === 'SHORT' ? entry - atr14 * 0.8 : entry + atr14 * 0.8;
  return {
    status: 'SIGNAL', strategyId: 'scalp_failed_breakout', strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, signal_direction: direction, signal_strength: 0.55,
    entry_condition: `${direction} failed breakout reversal`, proposed_entry: entry, stop_or_invalidation: stop, target,
    expected_holding_period: '10-60m', required_capital: entry, expected_quantity: 1,
    expected_gross_return: Math.abs(target - entry),
    supporting_evidence: [{ rangeHigh: rangeHigh!, rangeLow: rangeLow!, prevHigh: prevHigh!, prevLow: prevLow!, last: last!, atr14 }],
  };
}
