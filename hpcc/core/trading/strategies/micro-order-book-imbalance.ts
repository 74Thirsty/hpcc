import { averageTrueRange } from '../indicators.ts';

export interface OrderBookImbalanceBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface OrderBookImbalanceQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
  bidSize?: number | null;
  askSize?: number | null;
  bid_size?: number | null;
  ask_size?: number | null;
}

export interface OrderBookImbalanceLevel {
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
}

export interface OrderBookImbalanceBook {
  bids: readonly OrderBookImbalanceLevel[];
  asks: readonly OrderBookImbalanceLevel[];
}

export interface OrderBookImbalanceInput {
  instrument: string;
  timeframe: string;
  bars: readonly OrderBookImbalanceBar[];
  quote?: OrderBookImbalanceQuote | null;
  orderBook?: OrderBookImbalanceBook | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_order_book_imbalance';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type OrderBookImbalanceResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'micro_order_book_imbalance';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: number;
  expectedHoldingPeriod?: string;
  evidence: Readonly<Record<string, unknown>>;
};

const ID = 'micro_order_book_imbalance' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-016.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const depthSum = (levels: readonly OrderBookImbalanceLevel[]): number => levels.reduce((sum, level) => {
  const size = level.size ?? level.quantity;
  return sum + (finite(size) && size > 0 ? size : 0);
}, 0);

/** Source-grounded STRATEGY-016 order-book depth imbalance detector with quote-size proxy fallback. */
export function detectOrderBookImbalance(input: OrderBookImbalanceInput): OrderBookImbalanceResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  if (!Array.isArray(input.bars) || input.bars.length < 20) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 20, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }

  let bidDepth: number;
  let askDepth: number;
  let proxy: 'l2_order_book' | 'quote_sizes_only';
  if (input.orderBook) {
    if (!Array.isArray(input.orderBook.bids) || !Array.isArray(input.orderBook.asks)) {
      return {
        ...base,
        status: 'INSUFFICIENT_DATA',
        reason: 'invalid_order_book',
        missingData: ['L2_order_book'],
        evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
      };
    }
    bidDepth = depthSum(input.orderBook.bids);
    askDepth = depthSum(input.orderBook.asks);
    if (!(bidDepth + askDepth > 0)) {
      return {
        ...base,
        status: 'INSUFFICIENT_DATA',
        reason: 'invalid_order_book',
        missingData: ['L2_order_book'],
        evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, bidDepth, askDepth },
      };
    }
    proxy = 'l2_order_book';
  } else {
    const bidSize = input.quote?.bidSize ?? input.quote?.bid_size;
    const askSize = input.quote?.askSize ?? input.quote?.ask_size;
    if (!finite(bidSize) || !finite(askSize) || bidSize < 0 || askSize < 0 || bidSize + askSize <= 0) {
      return {
        ...base,
        status: 'INSUFFICIENT_DATA',
        reason: 'missing_order_book_or_bid_ask_size',
        missingData: ['L2_order_book_or_bid_ask_size'],
        evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
      };
    }
    bidDepth = bidSize;
    askDepth = askSize;
    proxy = 'quote_sizes_only';
  }

  const imbalance = (bidDepth - askDepth) / (bidDepth + askDepth);
  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    imbalance,
    bidDepth,
    askDepth,
    proxy,
  };

  const direction = imbalance > 0.2 ? 'LONG' : imbalance < -0.2 ? 'SHORT' : null;
  if (!direction) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'no_order_book_imbalance',
      evidence: { ...evaluation, threshold: 0.2 },
    };
  }

  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !finite(atr14) || atr14 <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_atr',
      missingData: ['atr14'],
      evidence: { ...evaluation },
    };
  }

  const lastClose = input.bars.at(-1)?.close;
  const entry = input.quote?.mid ?? input.quote?.last ?? lastClose;
  if (!finite(entry) || entry <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['quote_or_close'],
      evidence: { ...evaluation, atr14 },
    };
  }

  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.6 : entry + atr14 * 0.6,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    strength: 0.45,
    expectedHoldingPeriod: '1m-30m',
    evidence: { ...evaluation, atr14, note: 'Order-book imbalance exceeds the source 0.20 proxy threshold.' },
  };
}
