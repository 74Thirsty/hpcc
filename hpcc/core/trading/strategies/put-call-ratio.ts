import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface PutCallRatioInput {
  instrument: string;
  timeframe: string;
  bars: readonly MarketBar[];
  option?: { putCallRatio?: number | null };
  market?: { putCallRatio?: number | null };
}
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'opt_volume_oi_put_call'; reason: 'insufficient_data' | 'missing_put_call_ratio' | 'put_call_neutral' | 'missing_atr'; instrument: string; timeframe: string };
export type PutCallRatioResult = Decline | {
  status: 'SIGNAL'; strategyId: 'opt_volume_oi_put_call'; strategyVersion: '1.0.0'; instrument: string; timeframe: string;
  direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.42;
  expectedHoldingPeriod: '1-10d'; evidence: { source: 'stratagem:agent/strategies/STRATEGY-029.md'; putCallRatio: number };
};
const ID = 'opt_volume_oi_put_call' as const;
const decline = (input: PutCallRatioInput, status: Decline['status'], reason: Decline['reason']): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** Source-grounded PCR contrarian signal. Emits a proposal only; never places orders. */
export function detectPutCallRatio(input: PutCallRatioInput): PutCallRatioResult {
  if (input.bars.length < 20) return { ...decline(input, 'INSUFFICIENT_DATA', 'insufficient_data') };
  const rawRatio = input.option?.putCallRatio ?? input.market?.putCallRatio;
  const ratio = typeof rawRatio === 'number' && Number.isFinite(rawRatio) ? rawRatio : null;
  const px = input.bars.at(-1)?.close;
  if (ratio === null || typeof px !== 'number' || !Number.isFinite(px)) return decline(input, 'NO_SIGNAL', 'missing_put_call_ratio');
  const direction = ratio > 1.2 ? 'LONG' : ratio < 0.8 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'put_call_neutral');
  const atr = averageTrueRange(input.bars, 14);
  if (atr === null || !Number.isFinite(atr) || atr <= 0) return decline(input, 'NO_SIGNAL', 'missing_atr');
  const entry = px;
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop: direction === 'LONG' ? entry - atr : entry + atr,
    target: direction === 'LONG' ? entry + atr * 1.8 : entry - atr * 1.8, strength: 0.42,
    expectedHoldingPeriod: '1-10d', evidence: { source: 'stratagem:agent/strategies/STRATEGY-029.md', putCallRatio: ratio },
  };
}
