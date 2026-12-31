export type EvidenceStatus = 'KNOWN' | 'UNKNOWN' | 'PENDING' | 'UNVERIFIED';
export type EvidenceValue<T> =
  | { status: 'KNOWN'; value: T; sourcePaths: readonly string[] }
  | { status: 'UNKNOWN' | 'PENDING' | 'UNVERIFIED'; reason: string; sourcePaths: readonly string[] };

export interface StrategyDetectionContract {
  schema: 'hpcc.strategy-detection.v1';
  strategyId: string;
  name: string;
  family: string;
  version: string;
  provenance: { sourceDocument: string; sourceImplementation: string };
  implementation: { status: 'EXECUTABLE' | 'NOT_IMPLEMENTED' | 'POLICY_ONLY' | 'SETUP_GATE_ONLY'; detectorId?: string; modulePath?: string };
  assetClasses: EvidenceValue<readonly string[]>;
  instruments: EvidenceValue<readonly string[]>;
  marketData: EvidenceValue<readonly { kind: string; minimumBars: number }[]>;
  indicators: EvidenceValue<readonly { id: string; parameters: Readonly<Record<string, number | string | boolean>> }[]>;
  timeframes: EvidenceValue<readonly string[]>;
  regimes: EvidenceValue<readonly string[]>;
  events: EvidenceValue<readonly string[]>;
  cadence: EvidenceValue<{ evaluationIntervalMs: number; maximumLatencyMs: number }>;
  conditions: {
    setup: EvidenceValue<readonly string[]>;
    development: EvidenceValue<readonly string[]>;
    arming: EvidenceValue<readonly string[]>;
    confirmation: EvidenceValue<readonly string[]>;
    entry: EvidenceValue<readonly string[]>;
    exit: EvidenceValue<readonly string[]>;
    invalidation: EvidenceValue<readonly string[]>;
    expiration: EvidenceValue<readonly string[]>;
  };
  statisticalRequirements: EvidenceValue<readonly string[]>;
  costRequirements: EvidenceValue<readonly string[]>;
  riskRequirements: EvidenceValue<readonly string[]>;
  brokerAccountCompatibility: EvidenceValue<readonly string[]>;
  jurisdiction: EvidenceValue<string>;
  sopReferences: EvidenceValue<readonly string[]>;
  validationEvidence: EvidenceValue<readonly string[]>;
}

export interface ContractValidationResult { valid: boolean; errors: string[] }

const STRATEGY_001_SOURCE = 'agent/strategies/STRATEGY-001.md';
const known = <T>(value: T): EvidenceValue<T> => ({ status: 'KNOWN', value, sourcePaths: [STRATEGY_001_SOURCE] });
const unknown = (reason: string): EvidenceValue<never> => ({ status: 'UNKNOWN', reason, sourcePaths: [STRATEGY_001_SOURCE] });

/** Source-grounded first canonical strategy contract. Unknowns remain explicit. */
export const STRATEGY_001_CONTRACT: StrategyDetectionContract = {
  schema: 'hpcc.strategy-detection.v1',
  strategyId: 'adv_adaptive_moving_averages', name: 'Adaptive Moving Averages', family: 'advanced', version: '1.0.0',
  provenance: { sourceDocument: STRATEGY_001_SOURCE, sourceImplementation: 'agent/scripts/strategy/engines/remaining_strategies.mjs' },
  implementation: { status: 'EXECUTABLE', detectorId: 'adv_adaptive_moving_averages', modulePath: 'core/trading/strategies/adaptive-moving-averages.ts' },
  assetClasses: unknown('Per-strategy asset-class suitability is explicitly unknown in source.'),
  instruments: unknown('Per-strategy instruments are not specified in source.'),
  marketData: known([{ kind: 'CANDLE', minimumBars: 60 }, { kind: 'QUOTE', minimumBars: 0 }]),
  indicators: known<readonly { id: string; parameters: Readonly<Record<string, number>> }[]>([
    { id: 'kama', parameters: { efficiencyPeriod: 10, fast: 2, slow: 30 } },
    { id: 'atr', parameters: { period: 14, stopMultiplier: 1.2, targetMultiplier: 2 } },
  ]),
  timeframes: known(['1d', '1h', '15m', '5m']),
  regimes: unknown('Regime suitability is pending in source validation.'),
  events: known(['CANDLE', 'QUOTE']),
  cadence: unknown('No strategy evaluation interval or numeric latency threshold is recorded.'),
  conditions: {
    setup: known(['Compute KAMA(10,2,30) and the previous KAMA from close prices.']),
    development: unknown('No separate setup-development stage is specified.'),
    arming: unknown('No separate arming stage is specified.'),
    confirmation: known(['LONG when close > current KAMA > previous KAMA.', 'SHORT when close < current KAMA < previous KAMA.']),
    entry: known(['Use quote midpoint, falling back to latest close.']),
    exit: unknown('No strategy-specific exit code; stop/target lifecycle is external.'),
    invalidation: known(['missing_kama', 'no_kama_alignment', 'missing_atr']),
    expiration: unknown('No signal expiration is specified in strategy source.'),
  },
  statisticalRequirements: unknown('No strategy-specific statistical threshold is specified.'),
  costRequirements: unknown('No strategy-specific cost parameters are specified.'),
  riskRequirements: known(['ATR stop multiplier 1.2 and target multiplier 2.0; independent risk controls remain mandatory.']),
  brokerAccountCompatibility: unknown('No strategy-specific broker/account compatibility is established.'),
  jurisdiction: unknown('Strategy source does not establish a responsible runtime position.'),
  sopReferences: unknown('No strategy-specific SOP reference is established in the source.'),
  validationEvidence: known(['Historical net profitability negative or inconclusive; out-of-sample robustness pending.']),
};

const NON_EMPTY = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Validates a source-traceable contract; UNKNOWN is explicit, never silently inferred. */
export function validateStrategyContract(value: unknown): ContractValidationResult {
  const errors: string[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { valid: false, errors: ['contract must be an object'] };
  const contract = value as Partial<StrategyDetectionContract>;
  for (const field of ['strategyId', 'name', 'family', 'version'] as const) {
    if (!NON_EMPTY(contract[field])) errors.push(`${field} must be non-empty`);
  }
  if (contract.schema !== 'hpcc.strategy-detection.v1') errors.push('schema version is unsupported');
  if (!NON_EMPTY(contract.provenance?.sourceDocument) || !NON_EMPTY(contract.provenance?.sourceImplementation)) errors.push('provenance source paths are required');
  const impl = contract.implementation;
  if (!impl || !['EXECUTABLE', 'NOT_IMPLEMENTED', 'POLICY_ONLY', 'SETUP_GATE_ONLY'].includes(impl.status)) {
    errors.push('implementation status is invalid');
  } else if (impl.status === 'EXECUTABLE' && (!NON_EMPTY(impl.detectorId) || !NON_EMPTY(impl.modulePath))) {
    errors.push('executable implementation requires detectorId and modulePath');
  }
  const evidenceFields = [
    'assetClasses', 'instruments', 'marketData', 'indicators', 'timeframes', 'regimes', 'events', 'cadence',
    'statisticalRequirements', 'costRequirements', 'riskRequirements', 'brokerAccountCompatibility', 'jurisdiction',
    'sopReferences', 'validationEvidence',
  ] as const;
  for (const field of evidenceFields) validateEvidence(contract[field], field, errors);
  const conditionFields = ['setup', 'development', 'arming', 'confirmation', 'entry', 'exit', 'invalidation', 'expiration'] as const;
  if (!contract.conditions || typeof contract.conditions !== 'object') errors.push('conditions are required');
  else for (const field of conditionFields) validateEvidence(contract.conditions[field], `conditions.${field}`, errors);
  if (contract.implementation?.status === 'EXECUTABLE' && contract.conditions) {
    for (const field of ['setup', 'confirmation', 'entry', 'invalidation'] as const) {
      const condition = contract.conditions[field];
      if (condition?.status !== 'KNOWN' || !Array.isArray(condition.value) || condition.value.length === 0) {
        errors.push(`executable contract requires known ${field} conditions`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function validateEvidence(value: unknown, path: string, errors: string[]): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${path} evidence is required`);
    return;
  }
  const evidence = value as { status?: unknown; sourcePaths?: unknown; value?: unknown; reason?: unknown };
  if (!Array.isArray(evidence.sourcePaths) || evidence.sourcePaths.length === 0 || !evidence.sourcePaths.every(NON_EMPTY)) {
    errors.push(`${path} must include sourcePaths`);
  }
  if (evidence.status === 'KNOWN') {
    if (evidence.value === undefined) errors.push(`${path} known evidence requires value`);
  } else if (evidence.status === 'UNKNOWN' || evidence.status === 'PENDING' || evidence.status === 'UNVERIFIED') {
    if (!NON_EMPTY(evidence.reason)) errors.push(`${path} ${evidence.status} evidence requires reason`);
  } else {
    errors.push(`${path} evidence status is invalid`);
  }
}
