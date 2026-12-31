import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface IvRankPercentileInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  ivSeries?: readonly number[];
  currentIv?: number;
  quoteQuality?: { mid?: number };
}
type NoSignal = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'opt_iv_rank_percentile'; reason: 'missing_option_iv' | 'iv_rank_neutral' | 'missing_atr' | 'insufficient_data'; instrument: string; timeframe: string };
export type IvRankPercentileResult = NoSignal | {
  status: 'SIGNAL'; strategyId: 'opt_iv_rank_percentile'; strategyVersion: '1.0.0'; instrument: string;
  timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.45;
  expectedHoldingPeriod: '1-20d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-023.md'; iv: number; ivRank: number; ivPercentile: number; atr14: number };
};
const ID = 'opt_iv_rank_percentile' as const;
const noSignal = (input: IvRankPercentileInput, reason: NoSignal['reason']): NoSignal => ({
  status: 'NO_SIGNAL', strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe,
});

/** Source-grounded signal detector for STRATEGY-023; never places orders. */
export function detectIvRankPercentile(input: IvRankPercentileInput): IvRankPercentileResult {
  if (input.bars.length < 60) return { ...noSignal(input, 'insufficient_data'), status: 'INSUFFICIENT_DATA' };
  const series = input.ivSeries?.filter(Number.isFinite);
  const current = Number.isFinite(input.currentIv) ? input.currentIv : series?.at(-1);
  if (current === undefined || !Number.isFinite(current) || (!series?.length && input.currentIv === undefined)) return noSignal(input, 'missing_option_iv');
  const population = series?.length ? series : [current];
  const min = Math.min(...population);
  const max = Math.max(...population);
  const rank = max > min ? ((current - min) / (max - min)) * 100 : null;
  const percentile = (population.filter((value) => value <= current).length / population.length) * 100;
  const direction = rank !== null && rank < 20 ? 'LONG' : rank !== null && rank > 80 ? 'SHORT' : null;
  if (!direction) return noSignal(input, 'iv_rank_neutral');
  const price = input.quoteQuality?.mid ?? input.bars.at(-1)?.close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (!Number.isFinite(price) || atr14 === null || !Number.isFinite(atr14) || atr14 <= 0) return noSignal(input, 'missing_atr');
  const entry = price!;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop: direction === 'LONG' ? entry - atr14 : entry + atr14,
    target: direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5, strength: 0.45,
    expectedHoldingPeriod: '1-20d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-023.md', iv: current, ivRank: rank!, ivPercentile: percentile, atr14 },
  };
}
