export interface ThetaDecayBar {
  timestamp?: number;
  open?: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface ThetaDecayQuote {
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mid?: number | null;
  spread?: number | null;
  observedAt?: number | null;
  maxAge?: number | null;
}

export interface ThetaDecayOption {
  theta?: number | null;
  dte?: number | null;
  price?: number | null;
}

export interface ThetaDecayInput {
  instrument: string;
  timeframe: string;
  bars: readonly ThetaDecayBar[];
  quote?: ThetaDecayQuote | null;
  option?: ThetaDecayOption | null;
}

type Decline = {
  status: 'NO_SIGNAL' | 'INSUFFICIENT_DATA';
  strategyId: 'opt_theta_decay';
  strategyVersion: '1.0.0';
  instrument: string;
  timeframe: string;
  reason: string;
  missingData?: readonly string[];
  evidence?: Readonly<Record<string, unknown>>;
};

export type ThetaDecayResult = Decline;

const ID = 'opt_theta_decay' as const;
const SOURCE = 'stratagem:agent/strategies/STRATEGY-026.md';
const IMPLEMENTATION_SOURCE = 'agent/scripts/strategy/engines/missing_101_strategies.mjs';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Source-grounded STRATEGY-026 theta-decay diagnostic; non-directional. */
export function detectThetaDecay(input: ThetaDecayInput): ThetaDecayResult {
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

  const theta = input.option?.theta;
  const dte = input.option?.dte;
  const lastClose = input.bars.at(-1)?.close;
  const px = input.option?.price ?? input.quote?.mid ?? input.quote?.last ?? lastClose;
  const missingData: string[] = [];
  if (!finite(theta)) missingData.push('theta');
  if (!finite(dte)) missingData.push('dte');
  if (!finite(px) || px! <= 0) missingData.push('price');
  if (!finite(theta) || !finite(dte) || !finite(px) || px! <= 0) {
    return {
      ...base,
      status: 'INSUFFICIENT_DATA',
      reason: 'missing_theta_or_dte',
      missingData,
      evidence: { source: SOURCE, implementationSource: IMPLEMENTATION_SOURCE, option: input.option ?? null },
    };
  }

  const decaying = dte! > 0 && theta! < 0;
  const decayEstimateToExpiry = theta! * dte!;
  const commonEvidence = {
    source: SOURCE,
    implementationSource: IMPLEMENTATION_SOURCE,
    theta: theta!,
    dte: dte!,
    price: px!,
    estimatedRemainingDecay: decayEstimateToExpiry,
    isThetaDecayObserved: decaying,
  };
  if (decaying) {
    return {
      ...base,
      status: 'NO_SIGNAL',
      reason: 'theta_decay_non_directional',
      evidence: {
        ...commonEvidence,
        note: 'Theta decay observed; use as short-premium/risk management input, not standalone directional signal.',
      },
    };
  }
  return {
    ...base,
    status: 'NO_SIGNAL',
    reason: 'no_theta_decay_signal',
    evidence: {
      ...commonEvidence,
      note: 'Theta is non-negative or DTE is non-positive; no theta-decay management condition is present.',
    },
  };
}
