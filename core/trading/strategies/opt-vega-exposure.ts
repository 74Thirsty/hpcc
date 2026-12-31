export interface VegaExposureBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface VegaExposureQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface VegaExposureOption {
  vega?: number | null;
  implied_volatility?: number | null;
  iv?: number | null;
  positionSize?: number | null;
  contracts?: number | null;
}

export interface VegaExposureInput {
  instrument: string;
  timeframe: string;
  bars: readonly VegaExposureBar[];
  quote?: VegaExposureQuote | null;
  option?: VegaExposureOption | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'opt_vega_exposure';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type VegaExposureResult = Decline;

const ID = 'opt_vega_exposure' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-027.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-027 vega-exposure diagnostic; non-directional. */
export function detectVegaExposure(input: VegaExposureInput): VegaExposureResult {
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

  const vega = input.option?.vega;
  const iv = input.option?.implied_volatility ?? input.option?.iv;
  const missingData: string[] = [];
  if (!finite(vega)) missingData.push('vega');
  if (!finite(iv)) missingData.push('implied_volatility');
  if (!finite(vega) || !finite(iv)) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_vega_or_iv',
      missingData,
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, option: input.option ?? null },
    };
  }

  const contracts = finite(input.option?.contracts) ? input.option!.contracts! : finite(input.option?.positionSize) ? input.option!.positionSize! : 1;
  const totalVega = vega! * contracts;
  return {
    ...base,
    status: 'NO_SIGNAL',
    reason: 'vega_exposure_non_directional',
    evidence: {
      source: SOURCE,
      implementationSource: IMPLEMENTATION_SOURCE,
      vega: vega!,
      iv: iv!,
      contracts,
      totalVega,
      vegaTimesIv: vega! * iv!,
      perVolPointExposure: totalVega,
      note: 'Vega exposure computed; directional use requires volatility forecast integration.',
    },
  };
}
