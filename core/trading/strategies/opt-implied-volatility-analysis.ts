import { averageTrueRange } from '../indicators.ts';

export interface ImpliedVolatilityBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface ImpliedVolatilityQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface ImpliedVolatilityOption {
  implied_volatility?: number | null;
  iv?: number | null;
}

export interface ImpliedVolatilityAnalysisInput {
  instrument: string;
  timeframe: string;
  bars: readonly ImpliedVolatilityBar[];
  quote?: ImpliedVolatilityQuote | null;
  option?: ImpliedVolatilityOption | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'opt_implied_volatility_analysis';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type ImpliedVolatilityAnalysisResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'opt_implied_volatility_analysis';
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

const ID = 'opt_implied_volatility_analysis' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-022.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Matches agent/scripts/strategy/indicators/volatility.mjs historicalVolatility(values, 20). */
function historicalVolatility(values: readonly number[], period = 20): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  for (let index = period; index < values.length; index += 1) {
    const returns: number[] = [];
    let valid = true;
    for (let offset = index - period + 1; offset <= index; offset += 1) {
      const previous = values[offset - 1];
      const current = values[offset];
      if (!finite(previous) || !finite(current) || previous <= 0) {
        valid = false;
        break;
      }
      returns.push(Math.log(current / previous));
    }
    if (!valid || returns.length !== period) continue;
    const mean = returns.reduce((sum, value) => sum + value, 0) / period;
    const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (period - 1);
    out[index] = Math.sqrt(variance) * Math.sqrt(252);
  }
  return out;
}

/** Source-grounded STRATEGY-022 IV-vs-HV20 detector; emits proposals only. */
export function detectImpliedVolatilityAnalysis(input: ImpliedVolatilityAnalysisInput): ImpliedVolatilityAnalysisResult {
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

  const ivRaw = input.option?.implied_volatility ?? input.option?.iv;
  const iv = finite(ivRaw) && ivRaw >= 0 ? ivRaw : null;
  const closes = input.bars.map((bar) => bar.close).filter((value): value is number => finite(value));
  const hvSeries = historicalVolatility(closes, 20);
  const hvRaw = hvSeries.at(-1);
  const hv = finite(hvRaw) ? hvRaw : null;
  if (iv === null || hv === null) {
    const missingData: string[] = [];
    if (iv === null) missingData.push('implied_volatility');
    if (hv === null) missingData.push('hv20');
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_iv_or_hv',
      missingData,
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, iv, hv, closes: closes.length },
    };
  }

  const spread = iv - hv;
  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    iv,
    hv,
    spread,
    hvPeriod: 20,
    annualizationFactor: Math.sqrt(252),
  };
  if (Math.abs(spread) <= 0.05) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'iv_hv_neutral',
      evidence: { ...evaluation, threshold: 0.05, note: 'Absolute IV-HV20 spread is within +/-0.05.' },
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
  const lastClose = closes.at(-1);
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

  const direction = spread < -0.05 ? 'LONG' : 'SHORT';
  return {
    ...base,
    status: 'SIGNAL',
    direction,
    entry,
    stop: direction === 'LONG' ? entry - atr14 : entry + atr14,
    target: direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5,
    strength: 0.42,
    expectedHoldingPeriod: '1-20d',
    evidence: {
      ...evaluation,
      atr14,
      note: direction === 'LONG'
        ? 'Cheap IV versus HV20 (spread < -0.05) proxies long volatility.'
        : 'Rich IV versus HV20 (spread > 0.05) proxies short volatility.',
    },
  };
}
