import { averageTrueRange } from '../indicators.ts';

export interface OrderBookPressureBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface OrderBookPressureQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface OrderBookPressureLevel {
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
}

export interface OrderBookPressureBook {
  bids: readonly OrderBookPressureLevel[];
  asks: readonly OrderBookPressureLevel[];
}

export interface OrderBookPressureInput {
  instrument: string;
  timeframe: string;
  bars: readonly OrderBookPressureBar[];
  quote?: OrderBookPressureQuote | null;
  orderBook?: OrderBookPressureBook | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_order_book_pressure';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type OrderBookPressureResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'micro_order_book_pressure';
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

const ID = 'micro_order_book_pressure' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-017.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

type SideMetrics = { weighted: number; depth: number; levels: number; bestPrice: number | null };

function sideMetrics(levels: readonly OrderBookPressureLevel[], mid: number, isBid: boolean): SideMetrics {
  let weighted = 0;
  let depth = 0;
  let count = 0;
  let bestPrice: number | null = null;
  for (let index = 0; index < levels.length; index += 1) {
    const level = levels[index];
    const size = level.size ?? level.quantity;
    if (!finite(size) || size <= 0) continue;
    count += 1;
    depth += size;
    const price = finite(level.price) && level.price > 0 ? level.price : null;
    if (price !== null) bestPrice = bestPrice === null ? price : isBid ? Math.max(bestPrice, price) : Math.min(bestPrice, price);
    const relativeDistance = price !== null && mid > 0 ? Math.abs(price - mid) / mid : index * 0.01;
    const weight = size / (1 + relativeDistance * 100);
    weighted += weight;
  }
  return { weighted, depth, levels: count, bestPrice };
}

/** Source-grounded STRATEGY-017 distance-weighted L2 order-book pressure detector. */
export function detectOrderBookPressure(input: OrderBookPressureInput): OrderBookPressureResult {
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
  if (!input.orderBook || !Array.isArray(input.orderBook.bids) || !Array.isArray(input.orderBook.asks)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_order_book',
      missingData: ['L2_order_book'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const bidPrices = input.orderBook.bids
    .map((level) => level.price)
    .filter((price): price is number => finite(price) && price > 0);
  const askPrices = input.orderBook.asks
    .map((level) => level.price)
    .filter((price): price is number => finite(price) && price > 0);
  const bestBid = bidPrices.length > 0 ? Math.max(...bidPrices) : null;
  const bestAsk = askPrices.length > 0 ? Math.min(...askPrices) : null;
  const lastClose = input.bars.at(-1)?.close;
  const mid = finite(input.quote?.mid) && input.quote!.mid! > 0
    ? input.quote!.mid!
    : finite(input.quote?.last) && input.quote!.last! > 0
      ? input.quote!.last!
      : bestBid !== null && bestAsk !== null && bestAsk >= bestBid
        ? (bestBid + bestAsk) / 2
        : finite(lastClose) && lastClose! > 0
          ? lastClose!
          : null;
  if (mid === null || mid <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['quote_or_order_book_mid'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const bid = sideMetrics(input.orderBook.bids, mid, true);
  const ask = sideMetrics(input.orderBook.asks, mid, false);
  if (bid.levels === 0 || ask.levels === 0 || !(bid.weighted + ask.weighted > 0)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_order_book',
      missingData: ['L2_order_book'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, bidLevels: bid.levels, askLevels: ask.levels },
    };
  }

  const pressure = (bid.weighted - ask.weighted) / (bid.weighted + ask.weighted);
  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    pressure,
    bidPressure: bid.weighted,
    askPressure: ask.weighted,
    bidDepth: bid.depth,
    askDepth: ask.depth,
    bidLevels: bid.levels,
    askLevels: ask.levels,
    bestBid,
    bestAsk,
    mid,
    weighting: 'size / (1 + distance_from_mid/mid * 100)',
  };

  const direction = pressure > 0.2 ? 'LONG' : pressure < -0.2 ? 'SHORT' : null;
  if (!direction) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'no_order_book_pressure',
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

  const entry = input.quote?.mid ?? input.quote?.last ?? mid;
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
    strength: Math.min(1, 0.35 + Math.abs(pressure) * 0.5),
    expectedHoldingPeriod: '1m-30m',
    evidence: { ...evaluation, atr14, note: 'Distance-weighted L2 order-book pressure exceeds the 0.20 threshold.' },
  };
}
