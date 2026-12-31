import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface OptionsMomentumInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  option?: unknown;
}
type NoSignal = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'opt_options_momentum'; reason: 'missing_features' | 'no_options_momentum' | 'missing_atr' | 'insufficient_data'; instrument: string; timeframe: string };
export type OptionsMomentumResult = NoSignal | {
  status: 'SIGNAL'; strategyId: 'opt_options_momentum'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.48;
  expectedHoldingPeriod: '1-10d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-025.md'; px: number; roc10: number; relativeVolume: number | null; option: unknown };
};
const ID = 'opt_options_momentum' as const;
const noSignal = (input: OptionsMomentumInput, reason: NoSignal['reason']): NoSignal => ({ status: 'NO_SIGNAL', strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** Isolated source-grounded detector; emits levels only and never places orders. */
export function detectOptionsMomentum(input: OptionsMomentumInput): OptionsMomentumResult {
  if (input.bars.length < 30) return { ...noSignal(input, 'insufficient_data'), status: 'INSUFFICIENT_DATA' };
  const closes = input.bars.map((bar) => bar.close);
  const px = closes.at(-1)!;
  const previous = closes.at(-2)!;
  const base = closes.at(-11)!;
  const mom = Number.isFinite(base) && base !== 0 ? ((px - base) / base) * 100 : Number.NaN;
  const recentVolume = input.bars.slice(-20).map((bar) => bar.volume);
  const averageVolume = recentVolume.reduce((sum, value) => sum + value, 0) / recentVolume.length;
  const relativeVolume = Number.isFinite(averageVolume) && averageVolume > 0 ? recentVolume.at(-1)! / averageVolume : null;
  if (![px, previous, mom].every(Number.isFinite)) return noSignal(input, 'missing_features');
  const direction = mom > 1 && px > previous ? 'LONG' : mom < -1 && px < previous ? 'SHORT' : null;
  if (!direction) return noSignal(input, 'no_options_momentum');
  const atr = averageTrueRange(input.bars, 14);
  if (atr === null || !Number.isFinite(atr) || atr <= 0) return noSignal(input, 'missing_atr');
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry: px, stop: direction === 'LONG' ? px - atr : px + atr,
    target: direction === 'LONG' ? px + atr * 2 : px - atr * 2, strength: 0.48, expectedHoldingPeriod: '1-10d',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-025.md', px, roc10: mom, relativeVolume, option: input.option ?? null },
  };
}
