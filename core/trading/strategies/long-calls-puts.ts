import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface LongCallsPutsInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; option?: { ask?: number; premium?: number; mark?: number } }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'opt_long_calls_puts'; reason: string; instrument: string; timeframe: string };
export type LongCallsPutsResult = Decline | {
  status: 'SIGNAL'; strategyId: 'opt_long_calls_puts'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.5; expectedHoldingPeriod: '1-15d';
  evidence: { source: 'stratagem:agent/strategies/STRATEGY-024.md'; close: number; ema20: number; ema50: number; rsi14: number; optionPremium: number | null; atr14: number; option: LongCallsPutsInput['option'] };
};
const ID = 'opt_long_calls_puts' as const;
const decline = (input: LongCallsPutsInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
function ema(values: readonly number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let result = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (const value of values.slice(period)) result = value * k + result * (1 - k);
  return result;
}
function rsi(values: readonly number[], period: number): number | null {
  if (values.length < period + 1) return null;
  let gains = 0; let losses = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gains += delta; else losses -= delta;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

/** Source-grounded STRATEGY-024 detector; emits signals only, never orders. */
export function detectLongCallsPuts(input: LongCallsPutsInput): LongCallsPutsResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars)) throw new Error('invalid strategy input');
  if (input.bars.length < 30) return decline(input, 'INSUFFICIENT_DATA', 'required_bars');
  if (input.bars.some((bar) => !Number.isFinite(bar.close) || !Number.isFinite(bar.high) || !Number.isFinite(bar.low))) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const closes = input.bars.map((bar) => bar.close);
  const close = closes.at(-1)!;
  const ema20 = ema(closes, 20); const ema50 = ema(closes, 50); const rsi14 = rsi(closes, 14);
  if (ema20 === null || ema50 === null || rsi14 === null) return decline(input, 'NO_SIGNAL', 'missing_features');
  const direction = close > ema20 && ema20 > ema50 && rsi14 >= 50 ? 'LONG' : close < ema20 && ema20 < ema50 && rsi14 <= 50 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'no_directional_options_setup');
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !Number.isFinite(atr14) || atr14 <= 0) return decline(input, 'NO_SIGNAL', 'missing_atr');
  const entry = close;
  const option = input.option ?? {};
  const optionValue = option.ask ?? option.premium ?? option.mark;
  const optionPremium = optionValue === undefined || !Number.isFinite(optionValue) ? null : optionValue;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction,
    entry, stop: direction === 'LONG' ? entry - atr14 : entry + atr14, target: direction === 'LONG' ? entry + atr14 * 2 : entry - atr14 * 2,
    strength: 0.5, expectedHoldingPeriod: '1-15d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-024.md', close, ema20, ema50, rsi14, optionPremium, atr14, option } };
}
