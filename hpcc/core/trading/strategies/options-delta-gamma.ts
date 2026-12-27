import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface OptionsDeltaGammaInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  option?: { delta?: number; gamma?: number };
  quoteQuality?: { mid?: number };
}
export type OptionsDeltaGammaResult =
  | { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'opt_delta_and_gamma_analysis'; reason: 'missing_option_greeks' | 'delta_neutral' | 'missing_atr' | 'insufficient_data'; instrument: string; timeframe: string; missing?: readonly string[] }
  | {
      status: 'SIGNAL'; strategyId: 'opt_delta_and_gamma_analysis'; strategyVersion: '1.0.0'; instrument: string;
      timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.4;
      expectedHoldingPeriod: '1-10d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-021.md'; delta: number; gamma: number; atr14: number; optionGreeks: { delta: number; gamma: number } };
    };

const ID = 'opt_delta_and_gamma_analysis' as const;

/** Source-defined STRATEGY-021 delta threshold and ATR risk levels; not execution approval. */
export function detectOptionsDeltaGamma(input: OptionsDeltaGammaInput): OptionsDeltaGammaResult {
  if (input.bars.length < 20) {
    return { status: 'INSUFFICIENT_DATA', strategyId: ID, reason: 'insufficient_data', instrument: input.instrument, timeframe: input.timeframe };
  }
  const delta = input.option?.delta;
  const gamma = input.option?.gamma;
  const px = input.bars.at(-1)?.close;
  if (![delta, gamma, px].every((value) => typeof value === 'number' && Number.isFinite(value))) {
    return { status: 'NO_SIGNAL', strategyId: ID, reason: 'missing_option_greeks', missing: ['delta', 'gamma'], instrument: input.instrument, timeframe: input.timeframe };
  }
  const direction = delta! > 0.55 ? 'LONG' : delta! < -0.55 ? 'SHORT' : null;
  if (!direction) return { status: 'NO_SIGNAL', strategyId: ID, reason: 'delta_neutral', instrument: input.instrument, timeframe: input.timeframe };
  const entry = input.quoteQuality?.mid ?? px!;
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !Number.isFinite(atr14) || atr14 <= 0) {
    return { status: 'NO_SIGNAL', strategyId: ID, reason: 'missing_atr', instrument: input.instrument, timeframe: input.timeframe };
  }
  const stop = direction === 'LONG' ? entry - atr14 : entry + atr14;
  const target = direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument,
    timeframe: input.timeframe, direction, entry, stop, target, strength: 0.4, expectedHoldingPeriod: '1-10d',
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-021.md', delta: delta!, gamma: gamma!, atr14, optionGreeks: { delta: delta!, gamma: gamma! } },
  };
}
