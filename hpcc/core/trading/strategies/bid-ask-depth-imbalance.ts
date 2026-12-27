import { averageTrueRange } from '../indicators.ts';
import type { MarketBar } from './vwap-reclaim.ts';

export interface DepthLevel { size?: number; quantity?: number }
export interface BidAskDepthImbalanceInput {
  instrument: string; timeframe: string; bars: readonly MarketBar[];
  orderBook: { bids: readonly DepthLevel[]; asks: readonly DepthLevel[] };
  quote: { bid?: number | null; ask?: number | null; mid?: number | null; last?: number | null };
}
type Decline = { status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA'; strategyId: 'orderflow_bid_ask_imbalance'; reason: 'invalid_order_book' | 'imbalance_not_material' | 'insufficient_bars' | 'missing_atr'; instrument: string; timeframe: string };
export type BidAskDepthImbalanceResult = Decline | {
  status: 'SIGNAL'; strategyId: 'orderflow_bid_ask_imbalance'; strategyVersion: '1.0.0';
  instrument: string; timeframe: string; direction: 'LONG' | 'SHORT'; entry: number; stop: number; target: number;
  strength: number; expectedHoldingPeriod: '1m-30m'; evidence: { source: 'stratagem:.opencode/skills/strategy-030-bid-ask-depth-imbalance/SKILL.md'; bidDepth: number; askDepth: number; ratio: number };
};
const ID = 'orderflow_bid_ask_imbalance' as const;
const decline = (input: BidAskDepthImbalanceInput, status: Decline['status'], reason: Decline['reason']): Decline => ({ status, strategyId: ID, reason, instrument: input.instrument, timeframe: input.timeframe });
const levelSize = (level: DepthLevel): number => level.size ?? level.quantity ?? 0;

/** Source-grounded depth-ratio detector; emits a proposal only and never places orders. */
export function detectBidAskDepthImbalance(input: BidAskDepthImbalanceInput): BidAskDepthImbalanceResult {
  if (input.bars.length < 15) return decline(input, 'INSUFFICIENT_DATA', 'insufficient_bars');
  const bidDepth = input.orderBook.bids.reduce((sum, level) => sum + levelSize(level), 0);
  const askDepth = input.orderBook.asks.reduce((sum, level) => sum + levelSize(level), 0);
  const last = input.quote.mid ?? input.quote.last ?? input.bars.at(-1)?.close;
  const atr14 = averageTrueRange(input.bars, 14);
  if (![bidDepth, askDepth, last, atr14].every((value) => typeof value === 'number' && Number.isFinite(value)) ||
      bidDepth < 0 || askDepth < 0 || (bidDepth + askDepth) <= 0 || last === undefined || atr14 === null) {
    return decline(input, 'NO_SIGNAL', 'invalid_order_book');
  }
  const ratio = bidDepth / Math.max(askDepth, 1e-9);
  if (ratio < 1.3 && ratio > 1 / 1.3) return decline(input, 'NO_SIGNAL', 'imbalance_not_material');
  const direction = ratio > 1 ? 'LONG' : 'SHORT';
  const entry = direction === 'LONG' ? input.quote.ask ?? last : input.quote.bid ?? last;
  if (!Number.isFinite(entry) || atr14 <= 0) return decline(input, 'NO_SIGNAL', 'missing_atr');
  return {
    status: 'SIGNAL', strategyId: ID, strategyVersion: '1.0.0', instrument: input.instrument, timeframe: input.timeframe,
    direction, entry, stop: direction === 'LONG' ? entry - atr14 * 0.5 : entry + atr14 * 0.5,
    target: direction === 'LONG' ? entry + atr14 * 0.8 : entry - atr14 * 0.8,
    strength: Math.min(1, Math.abs(Math.log(ratio))), expectedHoldingPeriod: '1m-30m',
    evidence: { source: 'stratagem:.opencode/skills/strategy-030-bid-ask-depth-imbalance/SKILL.md', bidDepth, askDepth, ratio },
  };
}
