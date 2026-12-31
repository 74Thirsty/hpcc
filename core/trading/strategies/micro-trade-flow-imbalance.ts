import { averageTrueRange } from '../indicators.ts';

export interface TradeFlowBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface TradeFlowQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface TradeFlowPrint {
  timestamp?: number;
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
  volume?: number | null;
  side?: string | null;
  aggressorSide?: string | null;
  aggressor?: string | null;
}

export interface TradeFlowImbalanceInput {
  instrument: string;
  timeframe: string;
  bars: readonly TradeFlowBar[];
  quote?: TradeFlowQuote | null;
  timeAndSales?: readonly TradeFlowPrint[] | null;
  trades?: readonly TradeFlowPrint[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_trade_flow_imbalance';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type TradeFlowImbalanceResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'micro_trade_flow_imbalance';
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

const ID = 'micro_trade_flow_imbalance' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-019.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function sideOf(trade: TradeFlowPrint): 'buy' | 'sell' | null {
  const raw = trade.aggressorSide ?? trade.aggressor ?? trade.side;
  if (typeof raw !== 'string') return null;
  const side = raw.trim().toLowerCase();
  if (!side) return null;
  if (side === 'b' || side === 'buy' || side.includes('buy') || side.includes('bid')) return 'buy';
  if (side === 's' || side === 'sell' || side.includes('sell') || side.includes('ask')) return 'sell';
  return null;
}

function sizeOf(trade: TradeFlowPrint): number | null {
  const raw = trade.size ?? trade.quantity ?? trade.volume;
  return finite(raw) && raw > 0 ? raw : null;
}

/** Source-grounded STRATEGY-019 time-and-sales aggressor flow imbalance detector. */
export function detectTradeFlowImbalance(input: TradeFlowImbalanceInput): TradeFlowImbalanceResult {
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
  const prints = input.timeAndSales ?? input.trades;
  if (!Array.isArray(prints) || prints.length === 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_trade_flow',
      missingData: ['time_and_sales', 'aggressor_side'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  let buyVolume = 0;
  let sellVolume = 0;
  let validTrades = 0;
  for (const trade of prints) {
    const side = sideOf(trade);
    const size = sizeOf(trade);
    if (side === null || size === null) continue;
    validTrades += 1;
    if (side === 'buy') buyVolume += size;
    else sellVolume += size;
  }
  const totalVolume = buyVolume + sellVolume;
  if (validTrades === 0 || !(totalVolume > 0)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_trade_flow_inputs',
      missingData: ['time_and_sales', 'aggressor_side'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, tradesProvided: prints.length },
    };
  }

  const imbalance = (buyVolume - sellVolume) / totalVolume;
  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    buyVolume,
    sellVolume,
    totalVolume,
    imbalance,
    tradeCount: validTrades,
    threshold: 0.2,
  };
  if (Math.abs(imbalance) < 0.2) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'flow_imbalance_neutral',
      evidence: { ...evaluation, note: 'Aggressor-side trade flow imbalance is below the 0.20 threshold.' },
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

  const direction = imbalance > 0 ? 'LONG' : 'SHORT';
  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.7 : entry + atr14 * 0.7,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    strength: Math.min(1, Math.abs(imbalance)),
    expectedHoldingPeriod: '1m-30m',
    evidence: { ...evaluation, atr14, note: 'Aggressor-side trade flow imbalance exceeds the 0.20 threshold.' },
  };
}
