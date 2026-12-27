import { averageTrueRange } from '../indicators.ts';

export interface AutoregressiveBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface AutoregressiveQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface AutoregressiveModelInput {
  instrument: string;
  timeframe: string;
  bars: readonly AutoregressiveBar[];
  quote?: AutoregressiveQuote | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'quant_autoregressive_model';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type AutoregressiveModelResult = Decline | {
  status: 'SIGNAL';
  strategyId: 'quant_autoregressive_model';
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

const ID = 'quant_autoregressive_model' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-036.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-036 AR(1) OLS forecast detector; emits proposals only. */
export function detectAutoregressiveModel(input: AutoregressiveModelInput): AutoregressiveModelResult {
  const base = {
    strategyId: ID,
    strategyVersion: '1.0.0' as const,
    instrument: input.instrument,
    timeframe: input.timeframe,
  };
  const closes = Array.isArray(input.bars)
    ? input.bars.map((bar) => bar.close).filter((value): value is number => finite(value))
    : [];
  if (closes.length < 60) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'insufficient_bars',
      missingData: ['bars'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, requiredCloses: 60, receivedCloses: closes.length },
    };
  }

  const y = closes.slice(-60);
  const x = y.slice(0, -1);
  const yy = y.slice(1);
  const meanX = x.reduce((sum, value) => sum + value, 0) / x.length;
  const meanY = yy.reduce((sum, value) => sum + value, 0) / yy.length;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < x.length; index += 1) {
    numerator += (x[index] - meanX) * (yy[index] - meanY);
    denominator += (x[index] - meanX) ** 2;
  }
  const b = denominator !== 0 ? numerator / denominator : 0;
  const a = meanY - b * meanX;
  const px = y[y.length - 1];
  const pred = a + b * px;
  if (!finite(pred) || !finite(px) || px <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'invalid_ar_fit',
      missingData: ['closes'],
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, pred, px, a, b },
    };
  }

  const evaluation = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    pred,
    px,
    a,
    b,
    window: 60,
    forecastEdge: pred / px - 1,
  };
  const direction = pred > px * 1.001 ? 'LONG' : pred < px * 0.999 ? 'SHORT' : null;
  if (!direction) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'ar_no_edge',
      evidence: { ...evaluation, thresholdPct: 0.001 },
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
  const entry = input.quote?.mid ?? input.quote?.last ?? px;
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
    stop: direction === 'LONG' ? entry - atr14 : entry + atr14,
    target: direction === 'LONG' ? entry + atr14 * 1.5 : entry - atr14 * 1.5,
    strength: 0.4,
    expectedHoldingPeriod: '1-5d',
    evidence: { ...evaluation, atr14, note: `AR(1) forecast ${direction}` },
  };
}
