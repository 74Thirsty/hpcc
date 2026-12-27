import { averageTrueRange } from '../indicators.ts';

export interface CvdBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface CvdQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface TradePrint {
  timestamp?: number;
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
  volume?: number | null;
  side?: string | null;
  aggressorSide?: string | null;
  aggressor?: string | null;
}

export type CvdFeed = number | readonly number[] | {
  value?: number | null;
  cvd?: number | null;
  series?: readonly number[] | null;
};

export interface CumulativeVolumeDeltaInput {
  instrument: string;
  timeframe: string;
  bars: readonly CvdBar[];
  quote?: CvdQuote | null;
  cvd?: CvdFeed | null;
  timeAndSales?: readonly TradePrint[] | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_cumulative_volume_delta';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type CumulativeVolumeDeltaResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'micro_cumulative_volume_delta';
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

const ID = 'micro_cumulative_volume_delta' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-013.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function tradeSide(trade: TradePrint): 'buy' | 'sell' | null {
  const raw = trade.aggressorSide ?? trade.aggressor ?? trade.side;
  if (typeof raw !== 'string') return null;
  const side = raw.trim().toLowerCase();
  if (!side) return null;
  if (side === 'b' || side === 'buy' || side.includes('buy') || side.includes('bid')) return 'buy';
  if (side === 's' || side === 'sell' || side.includes('sell') || side.includes('ask')) return 'sell';
  return null;
}

function tradeSize(trade: TradePrint): number | null {
  const raw = trade.size ?? trade.quantity ?? trade.volume;
  return finite(raw) && raw > 0 ? raw : null;
}

function tradesToCvd(trades: readonly TradePrint[]): { series: number[]; buyVolume: number; sellVolume: number; validTrades: number } | null {
  let cumulative = 0;
  let buyVolume = 0;
  let sellVolume = 0;
  let validTrades = 0;
  const series: number[] = [];
  for (const trade of trades) {
    const side = tradeSide(trade);
    const size = tradeSize(trade);
    if (side === null || size === null) continue;
    validTrades += 1;
    if (side === 'buy') {
      buyVolume += size;
      cumulative += size;
    } else {
      sellVolume += size;
      cumulative -= size;
    }
    series.push(cumulative);
  }
  if (validTrades === 0) return null;
  return { series, buyVolume, sellVolume, validTrades };
}

function sumBarVolume(bars: readonly CvdBar[]): number {
  return bars.reduce((sum, bar) => sum + (finite(bar.volume) && bar.volume > 0 ? bar.volume : 0), 0);
}

function parseCvdFeed(feed: CvdFeed): number[] | null {
  if (finite(feed)) return [feed];
  if (Array.isArray(feed)) {
    const values = feed.filter((value): value is number => finite(value));
    return values.length > 0 ? values : null;
  }
  const container = feed as { value?: number | null; cvd?: number | null; series?: readonly number[] | null };
  const series = Array.isArray(container.series) ? container.series.filter((value): value is number => finite(value)) : [];
  if (series.length > 0) return series;
  const scalar = container.value ?? container.cvd;
  return finite(scalar) ? [scalar] : null;
}

/** Source-grounded STRATEGY-013 cumulative volume delta detector; proposals only. */
export function detectCumulativeVolumeDelta(input: CumulativeVolumeDeltaInput): CumulativeVolumeDeltaResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  if (!Array.isArray(input.bars) || input.bars.length < 30) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 30, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }

  let series: number[] | null = null;
  let buyVolume: number | null = null;
  let sellVolume: number | null = null;
  let validTrades: number | null = null;
  let feedSource: 'time_and_sales' | 'cvd' = 'cvd';

  if (Array.isArray(input.timeAndSales) && input.timeAndSales.length > 0) {
    const derived = tradesToCvd(input.timeAndSales);
    if (!derived) {
      return {
        ...base,
        status: 'INSUFFICIENT_DATA',
        reason: 'invalid_cvd_feed',
        missingData: ['aggressor_side_volume'],
        evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, timeAndSalesCount: input.timeAndSales.length },
      };
    }
    series = derived.series;
    buyVolume = derived.buyVolume;
    sellVolume = derived.sellVolume;
    validTrades = derived.validTrades;
    feedSource = 'time_and_sales';
  } else if (input.cvd !== undefined && input.cvd !== null) {
    series = parseCvdFeed(input.cvd);
    if (!series) {
      return {
        ...base,
        status: 'INSUFFICIENT_DATA',
        reason: 'invalid_cvd_feed',
        missingData: ['aggressor_side_volume'],
        evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
      };
    }
  } else {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_cvd_feed',
      missingData: ['aggressor_side_volume_or_cvd_feed'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  if (!series || series.length === 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_cvd_feed',
      missingData: ['aggressor_side_volume'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !finite(atr14) || atr14 <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_atr',
      missingData: ['atr14'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const lastClose = input.bars.at(-1)?.close;
  const reference = input.quote?.mid ?? input.quote?.last ?? lastClose;
  if (!finite(reference) || reference <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['quote_or_close'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  const window = series.slice(-Math.min(10, series.length));
  const cvdChange = window.length >= 2 ? window[window.length - 1] - window[0] : window[0];
  const cvd = series[series.length - 1];
  const totalFlowVolume = buyVolume !== null && sellVolume !== null
    ? buyVolume + sellVolume
    : sumBarVolume(input.bars);
  const normalizedDelta = totalFlowVolume > 0
    ? cvdChange / totalFlowVolume
    : cvdChange === 0 ? 0 : Math.sign(cvdChange);

  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    feedSource,
    cvd,
    cvdChange,
    normalizedDelta,
    totalVolume: totalFlowVolume,
    buyVolume,
    sellVolume,
    tradeCount: validTrades,
    seriesPoints: series.length,
    atr14,
  };

  if (!finite(normalizedDelta) || Math.abs(normalizedDelta) < 0.1) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'cvd_not_material',
      evidence: { ...evaluation, note: 'Cumulative volume delta change is below the 10% normalized flow threshold.' },
    };
  }

  const direction = normalizedDelta > 0 ? 'LONG' : 'SHORT';
  const strength = Math.min(1, Math.abs(normalizedDelta));
  const entry = reference;
  const stop = direction === 'LONG' ? entry - atr14 * 0.6 : entry + atr14 * 0.6;
  const target = direction === 'LONG' ? entry + atr14 : entry - atr14;

  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop,
    target,
    strength,
    expectedHoldingPeriod: '5m-2h',
    evidence: { ...evaluation, note: 'Aggressor-side cumulative volume delta change exceeds 10% of observed flow.' },
  };
}
