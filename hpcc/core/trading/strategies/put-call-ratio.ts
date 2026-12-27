import { averageTrueRange } from '../indicators.ts';

export interface PutCallRatioBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface PutCallRatioQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface PutCallRatioInput {
  instrument: string;
  timeframe: string;
  bars: readonly PutCallRatioBar[];
  quote?: PutCallRatioQuote | null;
  quoteQuality?: { mid?: number | null; last?: number | null };
  option?: {
    putCallRatio?: number | null;
    put_call_ratio?: number | null;
    putVolume?: number | null;
    callVolume?: number | null;
    putOpenInterest?: number | null;
    callOpenInterest?: number | null;
  } | null;
  market?: { putCallRatio?: number | null; put_call_ratio?: number | null } | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'opt_volume_oi_put_call';
  strategyVersion: '1.0.0';
  reason: 'insufficient_data' | 'missing_put_call_ratio' | 'put_call_neutral' | 'missing_atr' | 'missing_reference_price';
  instrument: string;
  timeframe: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type PutCallRatioResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'opt_volume_oi_put_call';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stop: number;
  target: number;
  strength: 0.42;
  expectedHoldingPeriod: '1-10d';
  evidence: {
    source: 'stratagem:agent/strategies/STRATEGY-029.md';
    implementationSource: string;
    putCallRatio: number;
    ratioSource: string;
    atr14: number;
    note: string;
  };
};

const ID = 'opt_volume_oi_put_call' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-029.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-029 PCR contrarian signal. Emits proposals only; never places orders. */
export function detectPutCallRatio(input: PutCallRatioInput): PutCallRatioResult {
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
      reason: 'insufficient_data',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredBars: 20, receivedBars: Array.isArray(input.bars) ? input.bars.length : 0 },
    };
  }

  const option = input.option;
  const market = input.market;
  let ratio: number | null = null;
  let ratioSource = 'unavailable';
  const directOption = option?.putCallRatio ?? option?.put_call_ratio;
  const directMarket = market?.putCallRatio ?? market?.put_call_ratio;
  if (finite(directOption)) {
    ratio = directOption;
    ratioSource = 'option_put_call_ratio';
  } else if (finite(directMarket)) {
    ratio = directMarket;
    ratioSource = 'market_put_call_ratio';
  } else if (option && finite(option.putVolume) && finite(option.callVolume) && option.callVolume > 0) {
    ratio = option.putVolume / option.callVolume;
    ratioSource = 'computed_option_volume';
  } else if (option && finite(option.putOpenInterest) && finite(option.callOpenInterest) && option.callOpenInterest > 0) {
    ratio = option.putOpenInterest / option.callOpenInterest;
    ratioSource = 'computed_option_open_interest';
  }

  if (ratio === null) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_put_call_ratio',
      missingData: ['put_call_ratio'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, note: 'Provide ctx.option.put_call_ratio or option volume/open-interest totals.' },
    };
  }

  const px = input.bars.at(-1)?.close;
  if (!finite(px) || px <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['close'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, putCallRatio: ratio, ratioSource },
    };
  }

  const direction = ratio > 1.2 ? 'LONG' : ratio < 0.8 ? 'SHORT' : null;
  if (!direction) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'put_call_neutral',
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, putCallRatio: ratio, ratioSource, thresholds: { longAbove: 1.2, shortBelow: 0.8 } },
    };
  }

  const atr14 = averageTrueRange(input.bars, 14);
  if (atr14 === null || !finite(atr14) || atr14 <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_atr',
      missingData: ['atr14'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, putCallRatio: ratio, ratioSource },
    };
  }

  const entry = input.quote?.mid ?? input.quoteQuality?.mid ?? input.quote?.last ?? input.quoteQuality?.last ?? px;
  if (!finite(entry) || entry <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_reference_price',
      missingData: ['quote_or_close'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, putCallRatio: ratio, ratioSource },
    };
  }

  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop: direction === 'LONG' ? entry - atr14 : entry + atr14,
    target: direction === 'LONG' ? entry + atr14 * 1.8 : entry - atr14 * 1.8,
    strength: 0.42,
    expectedHoldingPeriod: '1-10d',
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      putCallRatio: ratio,
      ratioSource,
      atr14,
      note: `Put/call ratio contrarian ${direction}`,
    },
  };
}
