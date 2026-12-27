import { averageTrueRange } from '../indicators.ts';
import type { MarketBar, Quote } from './vwap-reclaim.ts';

export interface MomentumRankingInput { instrument: string; timeframe: string; bars: readonly MarketBar[]; quote: Quote }
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA' | 'INAPPLICABLE'; strategyId: 'quant_momentum_ranking'; reason: string; instrument: string; timeframe: string };
type Signal = { status: 'SIGNAL'; strategyId: 'quant_momentum_ranking'; strategyVersion: '1.0.0'; instrument: string; timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number; strength: 0.44; evidence: { source: 'stratagem:agent/strategies/STRATEGY-043.md'; lookback: 60; lookbackReturn: number; atr14: number } };
export type MomentumRankingResult = Decline | Signal;
const ID = 'quant_momentum_ranking' as const;
const positive = (value: number) => Number.isFinite(value) && value > 0;
const decline = (input: MomentumRankingInput, status: Decline['status'], reason: string): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });

/** STRATEGY-043 source-grounded single-series momentum proxy, not a cross-sectional rank. */
export function detectMomentumRanking(input: MomentumRankingInput, now = Date.now()): MomentumRankingResult {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim() || !Array.isArray(input.bars) || !input.quote) throw new Error('invalid strategy input');
  if (!['1d', '1h', '15m', '5m'].includes(input.timeframe)) return decline(input, 'INAPPLICABLE', 'unsupported_timeframe');
  if (input.bars.length < 61) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const q = input.quote;
  if (!Number.isFinite(now) || !Number.isFinite(q.observedAt) || !Number.isFinite(q.maxAge) || q.maxAge < 0 || now < q.observedAt || now - q.observedAt > q.maxAge) return decline(input, 'INSUFFICIENT_DATA', 'stale_quote');
  if (!positive(q.bid) || !positive(q.ask) || q.ask < q.bid || input.bars.some((b, i) => !Number.isFinite(b.timestamp) || !positive(b.high) || !positive(b.low) || !positive(b.close) || !Number.isFinite(b.volume) || b.volume < 0 || b.high < b.low || (i > 0 && b.timestamp <= input.bars[i - 1].timestamp))) return decline(input, 'INSUFFICIENT_DATA', 'malformed_market_data');
  const close = input.bars.at(-1)!.close;
  const lookbackReturn = (close - input.bars.at(-61)!.close) / input.bars.at(-61)!.close;
  const direction = lookbackReturn > 0.05 ? 'LONG' : lookbackReturn < -0.05 ? 'SHORT' : null;
  if (!direction) return decline(input, 'NO_SIGNAL', 'momentum_rank_neutral');
  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !positive(atr14)) return decline(input, 'INSUFFICIENT_DATA', 'missing_atr');
  const entry = (q.bid + q.ask) / 2 || close;
  return { status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe, direction, entry,
    stop: direction === 'LONG' ? entry - atr14 * 1.2 : entry + atr14 * 1.2,
    target: direction === 'LONG' ? entry + atr14 * 2 : entry - atr14 * 2, strength: 0.44,
    evidence: { source: 'stratagem:agent/strategies/STRATEGY-043.md', lookback: 60, lookbackReturn, atr14 } };
}
