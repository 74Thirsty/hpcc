import assert from 'node:assert/strict';
import test from 'node:test';
import { STRATEGY_001_CONTRACT, validateStrategyContract, type StrategyDetectionContract } from '../core/trading/strategies/contract.ts';

const evidence = <T>(value: T, sourcePath: string) => ({ status: 'KNOWN' as const, value, sourcePaths: [sourcePath] });
const unknown = (reason: string, sourcePath: string) => ({ status: 'UNKNOWN' as const, reason, sourcePaths: [sourcePath] });
const source = 'agent/strategies/STRATEGY-001.md';

const contract: StrategyDetectionContract = {
  schema: 'hpcc.strategy-detection.v1',
  strategyId: 'adv_adaptive_moving_averages', name: 'Adaptive Moving Averages', family: 'advanced', version: '1.0.0',
  provenance: { sourceDocument: source, sourceImplementation: 'agent/scripts/strategy/engines/remaining_strategies.mjs' },
  implementation: { status: 'EXECUTABLE', detectorId: 'adv_adaptive_moving_averages', modulePath: 'core/trading/strategies/adaptive-moving-averages.ts' },
  assetClasses: unknown('Per-strategy class suitability is not in authoritative record.', source),
  instruments: unknown('Per-strategy instruments are not specified.', source),
  marketData: evidence([{ kind: 'CANDLE', minimumBars: 60 }, { kind: 'QUOTE', minimumBars: 0 }], source),
  indicators: evidence<readonly { id: string; parameters: Readonly<Record<string, number>> }[]>([{ id: 'kama', parameters: { efficiencyPeriod: 10, fast: 2, slow: 30 } }, { id: 'atr', parameters: { period: 14 } }], source),
  timeframes: evidence(['1d', '1h', '15m', '5m'], source),
  regimes: unknown('Regime suitability is pending validation.', source),
  events: evidence(['CANDLE', 'QUOTE'], source),
  cadence: unknown('No strategy evaluation interval or latency threshold is recorded.', source),
  conditions: {
    setup: evidence(['Compute KAMA(10,2,30) and previous KAMA from closes.'], source),
    development: unknown('No separate setup-development stage is specified.', source),
    arming: unknown('No separate arming stage is specified.', source),
    confirmation: evidence(['LONG when close > KAMA and current KAMA > previous KAMA; SHORT when close < KAMA and current KAMA < previous KAMA.'], source),
    entry: evidence(['Quote midpoint, falling back to latest close.'], source),
    exit: unknown('No strategy-specific exit code is present; stop/target lifecycle is external.', source),
    invalidation: evidence(['missing_kama', 'no_kama_alignment', 'missing_atr'], source),
    expiration: unknown('No alert expiration is specified in strategy source.', source),
  },
  statisticalRequirements: unknown('Strategy-specific statistical threshold is not specified.', source),
  costRequirements: unknown('Strategy-specific cost parameters are not specified.', source),
  riskRequirements: evidence(['ATR stop multiplier 1.2; target multiplier 2.0; independent global risk gate remains required.'], source),
  brokerAccountCompatibility: unknown('No strategy-specific broker/account compatibility is established.', source),
  jurisdiction: unknown('Responsible runtime position is not established by strategy source.', source),
  sopReferences: unknown('No strategy-specific SOP reference is established by strategy source.', source),
  validationEvidence: evidence(['Historical net profitability negative or inconclusive; out-of-sample robustness pending.'], source),
};

test('accepts source-grounded executable contract with explicit unknowns', () => {
  assert.deepEqual(validateStrategyContract(contract), { valid: true, errors: [] });
  assert.deepEqual(validateStrategyContract(STRATEGY_001_CONTRACT), { valid: true, errors: [] });
  assert.equal(STRATEGY_001_CONTRACT.strategyId, 'adv_adaptive_moving_averages');
  assert.equal(STRATEGY_001_CONTRACT.assetClasses.status, 'UNKNOWN');
});

test('rejects missing executable implementation and unprovenanced known semantics', () => {
  const bad = structuredClone(contract);
  bad.implementation.modulePath = '';
  bad.conditions.confirmation = { status: 'KNOWN', value: ['generic detector'], sourcePaths: [] };
  const result = validateStrategyContract(bad);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('modulePath')));
  assert.ok(result.errors.some((error) => error.includes('conditions.confirmation')));
});
