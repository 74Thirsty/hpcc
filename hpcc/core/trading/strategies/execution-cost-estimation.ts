export interface ExecutionCostBar {
  timestamp?: number;
  open?: number;
  high?: number;
  low?: number;
  close: number;
  volume?: number;
}

export interface ExecutionCostQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface ExecutionCostDepthLevel {
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
}

export interface ExecutionCostOrderBook {
  bids: readonly ExecutionCostDepthLevel[];
  asks: readonly ExecutionCostDepthLevel[];
}

export interface ExecutionCostInput {
  instrument: string;
  timeframe: string;
  bars: readonly ExecutionCostBar[];
  quoteQuality?: { spread?: number; mid?: number; bid?: number; ask?: number };
  quote?: ExecutionCostQuote | null;
  orderBook?: ExecutionCostOrderBook | null;
  trades?: readonly { size?: number | null; quantity?: number | null; price?: number | null; side?: string | null }[] | null;
}

type MissingFields = readonly string[];

export type ExecutionCostResult =
  | {
      status: 'INSUFFICIENT_DATA';
      strategyId: 'micro_execution_cost_estimation';
      strategyVersion: '1.0.0';
      reason: 'missing_quote_cost_inputs';
      instrument: string;
      timeframe: string;
      missingData: MissingFields;
      evidence: Readonly<Record<string, unknown>>;
    }
  | {
      status: 'ESTIMATE';
      strategyId: 'micro_execution_cost_estimation';
      strategyVersion: '1.0.0';
      instrument: string;
      timeframe: string;
      spread: number;
      price: number;
      spreadBps: number | null;
      note: 'Estimator only; not a directional trading signal.';
      evidence: Readonly<Record<string, unknown>>;
    };

const ID = 'micro_execution_cost_estimation' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-014.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const NOTE = 'Estimator only; not a directional trading signal.' as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const depthSum = (levels: readonly ExecutionCostDepthLevel[] | undefined): number | null => {
  if (!Array.isArray(levels)) return null;
  let sum = 0;
  for (const level of levels) {
    const size = level.size ?? level.quantity;
    if (finite(size) && size > 0) sum += size;
  }
  return sum;
};

/** Source-grounded STRATEGY-014 spread-cost estimator; emits no directional signal. */
export function estimateExecutionCost(input: ExecutionCostInput): ExecutionCostResult {
  const quote = input.quote;
  const quoteBid = finite(quote?.bid) ? quote!.bid! : finite(input.quoteQuality?.bid) ? input.quoteQuality!.bid! : null;
  const quoteAsk = finite(quote?.ask) ? quote!.ask! : finite(input.quoteQuality?.ask) ? input.quoteQuality!.ask! : null;
  const derivedSpread = quoteBid !== null && quoteAsk !== null && quoteAsk >= quoteBid ? quoteAsk - quoteBid : null;
  const spread = finite(input.quoteQuality?.spread)
    ? input.quoteQuality!.spread!
    : finite(quote?.spread)
      ? quote!.spread!
      : derivedSpread;
  const mid = finite(input.quoteQuality?.mid)
    ? input.quoteQuality!.mid!
    : finite(quote?.mid)
      ? quote!.mid!
      : quoteBid !== null && quoteAsk !== null
        ? (quoteBid + quoteAsk) / 2
        : finite(quote?.last)
          ? quote!.last!
          : input.bars.at(-1)?.close;
  const price = mid;

  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };

  if (!finite(spread) || !finite(price) || price <= 0) {
    const missingData: string[] = [];
    if (!finite(spread)) missingData.push('spread');
    if (!finite(price) || price <= 0) missingData.push('mid_or_close');
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_quote_cost_inputs',
      missingData,
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, spread: finite(spread) ? spread : null, price: finite(price) ? price : null },
    };
  }

  const spreadBps = price > 0 ? (spread / price) * 10_000 : null;
  const bidDepth = depthSum(input.orderBook?.bids);
  const askDepth = depthSum(input.orderBook?.asks);
  const validTrades = Array.isArray(input.trades)
    ? input.trades.filter((trade) => {
        const size = trade.size ?? trade.quantity;
        return finite(size) && size > 0;
      })
    : null;
  const tradeVolume = validTrades
    ? validTrades.reduce((sum, trade) => sum + (trade.size ?? trade.quantity ?? 0), 0)
    : null;

  return {
    ...base,
    status: 'ESTIMATE',
    spread,
    price,
    spreadBps,
    note: NOTE,
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      spread,
      price,
      spreadBps,
      quoteBid,
      quoteAsk,
      quoteSpread: derivedSpread,
      depthBasis: bidDepth !== null && askDepth !== null ? 'order_book_depth' : null,
      bidDepth,
      askDepth,
      depthImbalance: bidDepth !== null && askDepth !== null && bidDepth + askDepth > 0
        ? (bidDepth - askDepth) / (bidDepth + askDepth)
        : null,
      tradeCount: validTrades ? validTrades.length : null,
      tradeVolume,
      note: NOTE,
    },
  };
}
