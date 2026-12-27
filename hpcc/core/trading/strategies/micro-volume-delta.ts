import { averageTrueRange } from '../indicators.ts';

export interface VolumeDeltaBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface VolumeDeltaQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface VolumeDeltaTrade {
  timestamp?: number;
  price?: number | null;
  size?: number | null;
  quantity?: number | null;
  volume?: number | null;
  side?: string | null;
  aggressorSide?: string | null;
  aggressor?: string | null;
}

export type VolumeDeltaCvd = number | readonly number[] | {
  value?: number | null;
  delta?: number | null;
  buyVolume?: number | null;
  sellVolume?: number | null;
  series?: readonly number[] | null;
};

export interface VolumeDeltaInput {
  instrument: string;
  timeframe: string;
  bars: readonly VolumeDeltaBar[];
  quote?: VolumeDeltaQuote | null;
  timeAndSales?: readonly VolumeDeltaTrade[] | null;
  cvd?: VolumeDeltaCvd | null;
  orderFlow?: { buyVolume?: number | null; sellVolume?: number | null } | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'micro_volume_delta';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type VolumeDeltaResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'micro_volume_delta';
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

const ID = 'micro_volume_delta' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-020.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function sideOf(trade: VolumeDeltaTrade): 'buy' | 'sell' | null {
  const raw = trade.aggressorSide ?? trade.aggressor ?? trade.side;
  if (typeof raw !== 'string') return null;
  const side = raw.trim().toLowerCase();
  if (!side) return null;
  if (side === 'b' || side === 'buy' || side.includes('buy') || side.includes('bid')) return 'buy';
  if (side === 's' || side === 'sell' || side.includes('sell') || side.includes('ask')) return 'sell';
  return null;
}

function sizeOf(trade: VolumeDeltaTrade): number | null {
  const raw = trade.size ?? trade.quantity ?? trade.volume;
  return finite(raw) && raw > 0 ? raw : null;
}

function barVolumeSum(bars: readonly VolumeDeltaBar[]): number {
  return bars.reduce((sum, bar) => sum + (finite(bar.volume) && bar.volume > 0 ? bar.volume : 0), 0);
}

/** Source-grounded STRATEGY-020 volume-delta detector from time-and-sales or CVD feed. */
export function detectVolumeDelta(input: VolumeDeltaInput): VolumeDeltaResult {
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

  let delta: number | null = null;
  let buyVolume: number | null = null;
  let sellVolume: number | null = null;
  let totalVolume: number | null = null;
  let tradeCount: number | null = null;
  let feedSource: 'time_and_sales' | 'cvd' | 'order_flow' = 'cvd';

  if (Array.isArray(input.timeAndSales) && input.timeAndSales.length > 0) {
    let buy = 0;
    let sell = 0;
    let count = 0;
    for (const trade of input.timeAndSales) {
      const side = sideOf(trade);
      const size = sizeOf(trade);
      if (side === null || size === null) continue;
      count += 1;
      if (side === 'buy') buy += size;
      else sell += size;
    }
    if (count > 0 && buy + sell > 0) {
      buyVolume = buy;
      sellVolume = sell;
      totalVolume = buy + sell;
      delta = buy - sell;
      tradeCount = count;
      feedSource = 'time_and_sales';
    }
  }

  if (delta === null && input.cvd !== undefined && input.cvd !== null) {
    if (finite(input.cvd)) {
      delta = input.cvd;
      totalVolume = barVolumeSum(input.bars);
      feedSource = 'cvd';
    } else if (Array.isArray(input.cvd)) {
      const series = input.cvd.filter((value): value is number => finite(value));
      if (series.length > 0) {
        delta = series.length >= 2 ? series[series.length - 1] - series[series.length - 2] : series[0];
        totalVolume = barVolumeSum(input.bars);
        feedSource = 'cvd';
      }
    } else {
      const container = input.cvd as {
        value?: number | null;
        delta?: number | null;
        buyVolume?: number | null;
        sellVolume?: number | null;
        series?: readonly number[] | null;
      };
      if (finite(container.buyVolume) && finite(container.sellVolume)) {
        buyVolume = container.buyVolume;
        sellVolume = container.sellVolume;
        totalVolume = buyVolume + sellVolume;
        delta = buyVolume - sellVolume;
      } else if (finite(container.delta)) {
        delta = container.delta;
        totalVolume = barVolumeSum(input.bars);
      } else if (finite(container.value)) {
        delta = container.value;
        totalVolume = barVolumeSum(input.bars);
      } else if (Array.isArray(container.series)) {
        const series = container.series.filter((value): value is number => finite(value));
        if (series.length > 0) {
          delta = series.length >= 2 ? series[series.length - 1] - series[series.length - 2] : series[0];
          totalVolume = barVolumeSum(input.bars);
        }
      }
      feedSource = 'cvd';
    }
  }

  if (delta === null && input.orderFlow && finite(input.orderFlow.buyVolume) && finite(input.orderFlow.sellVolume)) {
    buyVolume = input.orderFlow.buyVolume;
    sellVolume = input.orderFlow.sellVolume;
    totalVolume = buyVolume + sellVolume;
    delta = buyVolume - sellVolume;
    feedSource = 'order_flow';
  }

  if (delta === null) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_volume_delta_feed',
      missingData: ['aggressor_side_volume'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE },
    };
  }

  if (totalVolume === null || totalVolume <= 0) {
    totalVolume = barVolumeSum(input.bars);
  }
  const normalizedDelta = totalVolume > 0 ? delta / totalVolume : delta === 0 ? 0 : Math.sign(delta);
  if (!finite(normalizedDelta)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_volume_delta_feed',
      missingData: ['aggressor_side_volume'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, delta },
    };
  }

  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    feedSource,
    delta,
    normalizedDelta,
    buyVolume,
    sellVolume,
    totalVolume,
    tradeCount,
    threshold: 0.15,
  };
  if (Math.abs(normalizedDelta) < 0.15) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'volume_delta_not_material',
      evidence: { ...evaluation, note: 'Normalized volume delta is below the 0.15 materiality threshold.' },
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

  const direction = normalizedDelta > 0 ? 'LONG' : 'SHORT';
  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop: direction === 'LONG' ? entry - atr14 * 0.7 : entry + atr14 * 0.7,
    target: direction === 'LONG' ? entry + atr14 : entry - atr14,
    strength: Math.min(1, Math.abs(normalizedDelta)),
    expectedHoldingPeriod: '5m-2h',
    evidence: { ...evaluation, atr14, note: 'Aggressor-side volume delta exceeds the 0.15 materiality threshold.' },
  };
}
