export interface LiquidityBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface LiquidityQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface DepthLevel {
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
}

export interface LiquidityOrderBook {
  bids: readonly DepthLevel[];
  asks: readonly DepthLevel[];
}

export interface LiquidityDetectionInput {
  instrument: string;
  timeframe: string;
  bars: readonly LiquidityBar[];
  quote?: LiquidityQuote | null;
  orderBook?: LiquidityOrderBook | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_liquidity_detection';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type LiquidityDetectionResult = Decline;

const ID = 'micro_liquidity_detection' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-015.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-015 L2 liquidity diagnostic; non-directional and never places orders. */
export function detectLiquidityDetection(input: LiquidityDetectionInput): LiquidityDetectionResult {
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
      missingData: ['L2_order_book_depth'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const parseSide = (levels: readonly DepthLevel[]) => {
    let depth = 0;
    let notional = 0;
    let count = 0;
    let bestPrice: number | null = null;
    for (const level of levels) {
      const size = level.size ?? level.quantity;
      if (!finite(size) || size <= 0) continue;
      depth += size;
      count += 1;
      if (finite(level.price) && level.price > 0) {
        notional += size * level.price;
        bestPrice = bestPrice === null ? level.price : Math.max(bestPrice, level.price);
      }
    }
    return { depth, notional, count, bestPrice };
  };

  const bid = parseSide(input.orderBook.bids);
  const ask = parseSide(input.orderBook.asks);
  const totalDepth = bid.depth + ask.depth;
  if (bid.count === 0 || ask.count === 0 || !(totalDepth > 0)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_order_book_depth',
      missingData: ['valid_order_book_depth'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, bidLevels: bid.count, askLevels: ask.count },
    };
  }

  let bestBid = bid.bestPrice;
  let bestAsk = ask.bestPrice;
  const bidPrices = input.orderBook.bids
    .map((level) => level.price)
    .filter((price): price is number => finite(price) && price > 0);
  const askPrices = input.orderBook.asks
    .map((level) => level.price)
    .filter((price): price is number => finite(price) && price > 0);
  if (bidPrices.length > 0) bestBid = Math.max(...bidPrices);
  if (askPrices.length > 0) bestAsk = Math.min(...askPrices);

  const quote = input.quote;
  const quoteBid = finite(quote?.bid) && quote!.bid! > 0 ? quote!.bid! : null;
  const quoteAsk = finite(quote?.ask) && quote!.ask! > 0 ? quote!.ask! : null;
  const resolvedBid = bestBid ?? quoteBid;
  const resolvedAsk = bestAsk ?? quoteAsk;
  const spread = finite(quote?.spread) && quote!.spread! >= 0
    ? quote!.spread!
    : resolvedBid !== null && resolvedAsk !== null && resolvedAsk >= resolvedBid
      ? resolvedAsk - resolvedBid
      : null;
  const mid = finite(quote?.mid) && quote!.mid! > 0
    ? quote!.mid!
    : resolvedBid !== null && resolvedAsk !== null
      ? (resolvedBid + resolvedAsk) / 2
      : input.bars.at(-1)?.close ?? null;
  const spreadBps = spread !== null && mid !== null && mid > 0 ? (spread / mid) * 10_000 : null;

  return {
    ...base,
    status: 'NO_SIGNAL',
    reason: 'liquidity_metrics_non_directional',
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      bidDepth: bid.depth,
      askDepth: ask.depth,
      totalDepth,
      depthImbalance: (bid.depth - ask.depth) / totalDepth,
      bidLevels: bid.count,
      askLevels: ask.count,
      bestBid: resolvedBid,
      bestAsk: resolvedAsk,
      mid,
      spread,
      spreadBps,
      bidNotional: bid.notional,
      askNotional: ask.notional,
      totalNotional: bid.notional + ask.notional,
      note: 'L2 liquidity diagnostics only; STRATEGY-015 defines no standalone directional trigger.',
    },
  };
}
