import test from 'node:test';
import assert from 'node:assert/strict';
import { SurveillanceEngine, type DetectionContract, type SurveillanceEvent } from '../core/trading/surveillance.ts';
import {
  CANONICAL_SURVEILLANCE_CONTRACTS,
  SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS,
} from '../core/trading/strategies/surveillance-registry.ts';
import {
  STRATEGY_SURVEILLANCE_SPECS,
  type StrategySurveillanceSpec,
} from '../core/trading/strategies/strategy-surveillance-specs.ts';
import { createStrategySurveillanceContract } from '../core/trading/strategies/strategy-surveillance-contracts.ts';
import { STRATEGY_CATALOG } from '../core/trading/strategies/catalog.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';


const contractById = new Map(CANONICAL_SURVEILLANCE_CONTRACTS.map((contract) => [contract.strategyId, contract]));
const specById = new Map(STRATEGY_SURVEILLANCE_SPECS.map((spec) => [spec.strategyId, spec]));

function event(payload: Record<string, unknown>, occurredAt = 1_000_000): SurveillanceEvent {
  return {
    id: `event-${occurredAt}`,
    kind: 'CANDLE',
    instrument: 'TEST',
    occurredAt,
    receivedAt: occurredAt,
    payload,
  };
}

function bars(count: number): { timestamp: number; high: number; low: number; close: number; volume: number }[] {
  return Array.from({ length: count }, (_, i) => ({ timestamp: i + 1, high: 102 + i, low: 98 + i, close: 100 + i, volume: 10 }));
}

function quote(occurredAt: number, close = 100): Record<string, number> {
  return { bid: close - 0.1, ask: close + 0.1, mid: close, observedAt: occurredAt, maxAge: 60_000 };
}

function validPayload(spec: StrategySurveillanceSpec, occurredAt: number): Record<string, unknown> {
  const count = Math.max(spec.requiredBars, 1);
  const series = bars(count);
  return {
    timeframe: spec.timeframes[0] ?? '1d',
    bars: series,
    quote: quote(occurredAt, series.at(-1)!.close),
  };
}

function mapDetectorResult(spec: StrategySurveillanceSpec, result: unknown): { state: string; reason: string } | null {
  if (typeof result !== 'object' || result === null) return null;
  const value = result as { status?: unknown; reason?: unknown };
  const reason = typeof value.reason === 'string' && value.reason.trim() !== '' ? value.reason : undefined;
  if (value.status === 'SIGNAL') return { state: 'TRIGGERED', reason: reason ?? `${spec.strategyId}_signal` };
  if (value.status === 'NO_SIGNAL') return { state: 'MONITORING', reason: reason ?? 'no_signal' };
  if (value.status === 'INSUFFICIENT_DATA') return { state: 'DORMANT', reason: reason ?? 'insufficient_data' };
  if (value.status === 'INAPPLICABLE') return { state: 'DORMANT', reason: reason ?? 'inapplicable' };
  const status = typeof value.status === 'string' ? value.status : 'UNKNOWN';
  return { state: 'DORMANT', reason: reason ?? `detector_${status.toLowerCase()}` };
}

test('canonical registry contains 101 unique strategy-specific contracts and no generic bindings', () => {
  const ids = CANONICAL_SURVEILLANCE_CONTRACTS.map((contract) => contract.strategyId);
  assert.equal(ids.length, 101);
  assert.equal(new Set(ids).size, 101);
  assert.equal(SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS.length, 101);
  assert.equal(CANONICAL_SURVEILLANCE_CONTRACTS.length - SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS.length, 0);
  assert.deepEqual([...ids].sort(), STRATEGY_CATALOG.map((entry) => entry.id).sort());
});

test('98 specification-driven contracts are individually grounded in an authoritative strategy document', () => {
  assert.equal(STRATEGY_SURVEILLANCE_SPECS.length, 98);
  const ids = new Set<string>();
  for (const spec of STRATEGY_SURVEILLANCE_SPECS) {
    assert.ok(!ids.has(spec.strategyId), `duplicate spec ${spec.strategyId}`);
    ids.add(spec.strategyId);
    assert.match(spec.sourceDocument, /^agent\/strategies\/STRATEGY-\d{3}\.md$/);
    assert.equal(spec.sourceDocument, `agent/strategies/STRATEGY-${String(spec.strategyNumber).padStart(3, '0')}.md`);
    assert.ok(Number.isInteger(spec.requiredBars) && spec.requiredBars > 0, spec.strategyId);
    assert.ok(spec.eventKinds.length > 0, spec.strategyId);
    assert.ok(spec.dependencies.length > 0, spec.strategyId);
    assert.equal(contractById.get(spec.strategyId)?.eventKinds.length, spec.eventKinds.length, spec.strategyId);
  }
  assert.equal(specById.size, 98);
});

test('every strategy-specific contract rejects malformed, short-bar and unsupported-timeframe payloads', () => {
  for (const [strategyId, contract] of contractById) {
    const malformed = contract.evaluate(event({}), 'DORMANT');
    assert.equal(malformed?.state, 'DORMANT', strategyId);
    assert.equal(malformed?.reason, 'invalid_market_payload', strategyId);

    const spec = specById.get(strategyId);
    if (spec) {
      const short = contract.evaluate(event({ timeframe: spec.timeframes[0] ?? '1d', bars: [], quote: quote(1_000_000) }), 'DORMANT');
      assert.equal(short?.reason, 'insufficient_bars', strategyId);
      assert.equal((short?.evidence as Record<string, unknown>).requiredBars, spec.requiredBars, strategyId);

      if (spec.timeframes.length > 0) {
        const unsupported = contract.evaluate(event({ timeframe: '2w', bars: bars(spec.requiredBars), quote: quote(1_000_000) }), 'DORMANT');
        assert.equal(unsupported?.reason, 'unsupported_timeframe', strategyId);
      }

      const missingQuote = contract.evaluate(event({ timeframe: spec.timeframes[0] ?? '1d', bars: bars(spec.requiredBars) }), 'DORMANT');
      assert.equal(missingQuote?.reason, 'missing_quote', strategyId);
    }
  }
});

test('hand-written contracts enforce source-specific gates and contain malformed detector inputs', () => {
  const handWritten = [
    { id: 'adv_adaptive_moving_averages', requiredBars: 60 },
    { id: 'adv_breakout_continuation', requiredBars: 60 },
    { id: 'adv_elliott_wave_analysis', requiredBars: 120 },
  ];
  for (const { id, requiredBars } of handWritten) {
    const contract = contractById.get(id);
    assert.ok(contract, id);

    const short = contract.evaluate(event({
      timeframe: '1d', bars: bars(requiredBars - 1), quote: quote(1_000_000),
    }), 'DORMANT');
    assert.equal(short?.state, 'DORMANT', id);
    assert.equal(short?.reason, 'insufficient_bars', id);

    const unsupported = contract.evaluate(event({
      timeframe: '2w', bars: bars(requiredBars), quote: quote(1_000_000),
    }), 'DORMANT');
    assert.equal(unsupported?.state, 'DORMANT', id);
    assert.equal(unsupported?.reason, 'unsupported_timeframe', id);

    const missingQuote = contract.evaluate(event({
      timeframe: '1d', bars: bars(requiredBars),
    }), 'DORMANT');
    assert.equal(missingQuote?.state, 'DORMANT', id);
    assert.equal(missingQuote?.reason, 'missing_quote', id);

    const staleQuote = contract.evaluate(event({
      timeframe: '1d', bars: bars(requiredBars),
      quote: { bid: 99, ask: 101, observedAt: 1, maxAge: 10 },
    }), 'DORMANT');
    assert.equal(staleQuote?.state, 'DORMANT', id);
    assert.equal(staleQuote?.reason, 'stale_quote', id);

    const malformedBars = Array.from({ length: requiredBars }, () => null);
    const badDetectorInput = contract.evaluate(event({
      timeframe: '1d', bars: malformedBars, quote: quote(1_000_000),
    }), 'DORMANT');
    assert.equal(badDetectorInput?.state, 'DORMANT', id);
    assert.equal(badDetectorInput?.reason, 'detector_error', id);
  }
});

test('hand-written contracts do not invent a signal from a neutral complete candle snapshot', () => {
  for (const id of ['adv_adaptive_moving_averages', 'adv_breakout_continuation', 'adv_elliott_wave_analysis']) {
    const contract = contractById.get(id);
    assert.ok(contract, id);
    const requiredBars = id === 'adv_elliott_wave_analysis' ? 120 : 60;
    const flat = Array.from({ length: requiredBars }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));
    const transition = contract.evaluate(event({
      timeframe: '1d', bars: flat, quote: quote(1_000_000, 100),
    }), 'DORMANT');
    assert.ok(transition, id);
    assert.ok(transition.state === 'MONITORING' || transition.state === 'DORMANT', `${id}:${transition.state}`);
    assert.notEqual(transition.state, 'TRIGGERED', id);
  }
});

test('every canonical contract rejects stale and invalid quotes before detector invocation', () => {
  for (const [strategyId, contract] of contractById) {
    const spec = specById.get(strategyId);
    const requiredBars = spec?.requiredBars ?? (strategyId === 'adv_elliott_wave_analysis' ? 120 : 60);
    const timeframe = spec?.timeframes[0] ?? '1d';

    const stale = contract.evaluate(event({
      timeframe, bars: bars(requiredBars),
      quote: { bid: 99, ask: 101, mid: 100, observedAt: 1, maxAge: 10 },
    }), 'DORMANT');
    assert.equal(stale?.state, 'DORMANT', strategyId);
    assert.equal(stale?.reason, 'stale_quote', strategyId);

    const invalid = contract.evaluate(event({
      timeframe, bars: bars(requiredBars),
      quote: { bid: -1, ask: 0, observedAt: 1_000_000, maxAge: 60_000 },
    }), 'DORMANT');
    assert.equal(invalid?.state, 'DORMANT', strategyId);
    assert.equal(invalid?.reason, 'invalid_quote', strategyId);
  }
});

test('specification-driven contracts contain detector exceptions and non-object results', () => {
  const spec = specById.get('adv_dca');
  assert.ok(spec);
  const payload = validPayload(spec, 1_000_000);

  const throwing = createStrategySurveillanceContract(spec, () => {
    throw new Error('detector failure');
  });
  const contained = throwing.evaluate(event(payload), 'DORMANT');
  assert.equal(contained?.state, 'DORMANT');
  assert.equal(contained?.reason, 'detector_error');

  const invalid = createStrategySurveillanceContract(spec, () => null);
  const rejected = invalid.evaluate(event(payload), 'DORMANT');
  assert.equal(rejected?.state, 'DORMANT');
  assert.equal(rejected?.reason, 'invalid_detector_result');
});

test('every specification-driven contract routes a positive detector result to a non-authorizing strategy-specific trigger', () => {
  for (const spec of STRATEGY_SURVEILLANCE_SPECS) {
    const signalReason = `${spec.strategyId}:verified_signal`;
    const contract = createStrategySurveillanceContract(spec, () => ({
      status: 'SIGNAL', reason: signalReason, evidence: { source: spec.sourceDocument },
    }));
    const payload = validPayload(spec, 1_000_000);
    const transition = contract.evaluate(event(payload), 'DORMANT');
    assert.equal(transition?.state, 'TRIGGERED', spec.strategyId);
    assert.equal(transition?.reason, signalReason, spec.strategyId);
    const evidence = transition?.evidence as Record<string, unknown>;
    assert.equal(evidence.strategyId, spec.strategyId);
    assert.equal(evidence.sourceDocument, spec.sourceDocument);
    assert.equal(evidence.detectorStatus, 'SIGNAL');
  }
});

test('every specification-driven contract maps negative and insufficient-data results without inventing a signal', () => {
  for (const spec of STRATEGY_SURVEILLANCE_SPECS) {
    const negative = createStrategySurveillanceContract(spec, () => ({ status: 'NO_SIGNAL', reason: 'strategy_declined' }));
    const payload = validPayload(spec, 1_000_000);
    const monitoring = negative.evaluate(event(payload), 'DORMANT');
    assert.equal(monitoring?.state, 'MONITORING', spec.strategyId);
    assert.equal(monitoring?.reason, 'strategy_declined', spec.strategyId);

    const insufficient = createStrategySurveillanceContract(spec, () => ({ status: 'INSUFFICIENT_DATA', reason: 'missing_input' }));
    const dormant = insufficient.evaluate(event(payload), 'DORMANT');
    assert.equal(dormant?.state, 'DORMANT', spec.strategyId);
    assert.equal(dormant?.reason, 'missing_input', spec.strategyId);
  }
});

test('each contract delegates to its exact-ID detector and preserves the detector state', () => {
  for (const spec of STRATEGY_SURVEILLANCE_SPECS) {
    const contract = contractById.get(spec.strategyId)!;
    const occurredAt = 1_000_000;
    const payload = validPayload(spec, occurredAt);
    const input = { ...payload, instrument: 'TEST', quoteQuality: payload.quote };
    let expected: { state: string; reason: string } | null = null;
    let threw = false;
    try {
      expected = mapDetectorResult(spec, spec.detector(input, occurredAt));
    } catch {
      threw = true;
    }
    const transition = contract.evaluate(event(payload, occurredAt), 'DORMANT');
    if (threw) {
      assert.equal(transition?.state, 'DORMANT', spec.strategyId);
      assert.equal(transition?.reason, 'detector_error', spec.strategyId);
      continue;
    }
    assert.ok(expected, spec.strategyId);
    assert.equal(transition?.state, expected.state, spec.strategyId);
    assert.equal(transition?.reason, expected.reason, spec.strategyId);
  }
});

test('a real detector signal becomes a surveillance alert that cannot authorize execution', () => {
  // STRATEGY-058 Donchian breakout has a deterministic source-grounded fixture.
  const spec = specById.get('strat_breakout_donchian');
  assert.ok(spec);
  const contract = contractById.get('strat_breakout_donchian')!;
  const series = [
    ...Array.from({ length: 59 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 })),
    { timestamp: 60, high: 112, low: 100, close: 111, volume: 10 },
  ];
  const engine = new SurveillanceEngine({ contracts: [contract], maxEvents: 4 });
  const alerts = engine.ingest({
    id: 'donchian-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: 1_000_000, receivedAt: 1_000_000,
    payload: { timeframe: '1d', bars: series, quote: quote(1_000_000, 111) },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'strat_breakout_donchian');
  assert.equal(alerts[0].state, 'TRIGGERED');
  assert.equal(alerts[0].executionAuthorized, false);
  assert.equal((alerts[0].evidence as Record<string, unknown>).sourceDocument, 'agent/strategies/STRATEGY-058.md');
});

test('non-candle event kinds route only to subscribed contracts and pass domain payloads to detectors', () => {
  const orderBookContract = contractById.get('micro_order_book_imbalance');
  const optionsContract = contractById.get('opt_implied_volatility_analysis');
  const crossAssetContract = contractById.get('quant_cointegration');
  const unsubscribed = contractById.get('adv_dca');
  assert.ok(orderBookContract && optionsContract && crossAssetContract && unsubscribed);
  assert.ok(orderBookContract.eventKinds.includes('ORDER_BOOK'));
  assert.ok(optionsContract.eventKinds.includes('OPTIONS_CHAIN'));
  assert.ok(crossAssetContract.eventKinds.includes('CROSS_ASSET'));
  assert.ok(!unsubscribed.eventKinds.includes('ORDER_BOOK'));

  const engine = new SurveillanceEngine({
    contracts: [orderBookContract, optionsContract, crossAssetContract, unsubscribed], maxEvents: 10,
  });
  const now = 1_000_000;

  const orderBookBars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));
  const orderBookAlerts = engine.ingest({
    id: 'order-book-1', kind: 'ORDER_BOOK', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: {
      timeframe: '1d', bars: orderBookBars, quote: quote(now, 100),
      orderBook: { bids: [{ price: 100, size: 10 }], asks: [{ price: 101, size: 1 }] },
    },
  });
  assert.equal(orderBookAlerts.length, 1);
  assert.equal(orderBookAlerts[0].strategyId, 'micro_order_book_imbalance');
  assert.equal(orderBookAlerts[0].executionAuthorized, false);

  const optionBars = Array.from({ length: 30 }, (_, i) => {
    const close = 100 + i * 0.05 + (i % 2 ? 0.5 : -0.5);
    return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 };
  });
  const optionAlerts = engine.ingest({
    id: 'options-chain-1', kind: 'OPTIONS_CHAIN', instrument: 'OPT', occurredAt: now + 1, receivedAt: now + 1,
    payload: {
      timeframe: '1d', bars: optionBars, quote: quote(now + 1, optionBars.at(-1)!.close),
      option: { implied_volatility: 2 },
    },
  });
  assert.equal(optionAlerts.length, 1);
  assert.equal(optionAlerts[0].strategyId, 'opt_implied_volatility_analysis');
  assert.equal(optionAlerts[0].executionAuthorized, false);

  const crossBars = Array.from({ length: 80 }, (_, i) => ({ timestamp: i + 1, high: 100 + i + 1, low: 100 + i - 1, close: 100 + i, volume: 10 }));
  const pairBars = crossBars.map((bar, i) => ({
    ...bar, high: bar.high + (i === 79 ? 12 : 0), low: bar.low + (i === 79 ? 12 : 0), close: bar.close + (i === 79 ? 12 : 0),
  }));
  const crossAlerts = engine.ingest({
    id: 'cross-asset-1', kind: 'CROSS_ASSET', instrument: 'PAIR', occurredAt: now + 2, receivedAt: now + 2,
    payload: { timeframe: '1d', bars: crossBars, quote: quote(now + 2, crossBars.at(-1)!.close), pairBars },
  });
  assert.equal(crossAlerts.length, 1);
  assert.equal(crossAlerts[0].strategyId, 'quant_cointegration');
  assert.equal(crossAlerts[0].executionAuthorized, false);
  assert.equal(engine.snapshot().processedEvents, 3);
});

test('every contract is reachable through the canonical application runtime', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  assert.equal(runtime.health().strategyCatalog.surveillanceBoundDetectors, 101);
  for (const contract of CANONICAL_SURVEILLANCE_CONTRACTS as readonly DetectionContract[]) {
    const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
      id: `runtime-${contract.strategyId}`, kind: contract.eventKinds[0], instrument: 'TEST',
      occurredAt: 2_000_000, receivedAt: 2_000_000, payload: {},
    });
    assert.equal(alerts.length, 0, contract.strategyId);
  }
});

test('STRATEGY-051 breakout is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = [
    ...Array.from({ length: 15 }, (_, i) => ({
      timestamp: `2025-01-01T09:${String(30 + i).padStart(2, '0')}:00Z`,
      high: 101, low: 99, close: 100, volume: 10,
    })),
    ...Array.from({ length: 14 }, (_, i) => ({
      timestamp: `2025-01-01T09:${String(46 + i).padStart(2, '0')}:00Z`,
      high: 101, low: 99, close: 100, volume: 10,
    })),
    { timestamp: '2025-01-01T10:00:00Z', high: 104, low: 100, close: 103, volume: 30 },
  ];
  const eventTime = Date.parse('2025-01-01T10:00:00Z');
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-orb-boundary', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: eventTime, receivedAt: eventTime,
    payload: { timeframe: '1m', bars, quote: { bid: 102.9, ask: 103.1, mid: 103, observedAt: eventTime, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'scalp_orb_breakout');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-048 mean-reversion signal is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 30 }, (_, i) => {
    const close = i === 29 ? 90 : 100;
    return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 1 };
  });
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-mean-reversion-048', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 4_000_000, receivedAt: 4_000_000,
    payload: { timeframe: '5m', bars, quote: { bid: 89, ask: 90, mid: 89.5, observedAt: 4_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'scalp_mean_reversion');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-050 momentum continuation is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 30 }, (_, i) => {
    const close = 100 + i;
    return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: i === 29 ? 200 : 100 };
  });
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-momentum-050', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 5_000_000, receivedAt: 5_000_000,
    payload: { timeframe: '1m', bars, quote: { bid: 129, ask: 130, mid: 129.5, observedAt: 5_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'scalp_momentum_continuation');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-049 micro-pullback signal is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const closes = [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 116, 115, 114, 115, 116];
  const bars = closes.map((close, i) => ({ timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 100 + i }));
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-pullback-049', kind: 'CANDLE', instrument: 'XYZ',
    occurredAt: 6_000_000, receivedAt: 6_000_000,
    payload: { timeframe: '1m', bars, quote: { bid: 115.9, ask: 116.1, mid: 116, observedAt: 6_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'scalp_micro_pullback');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-052 VWAP reclaim is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 29 }, (_, index) => ({
    timestamp: index + 1, high: 100.2, low: 99.8, close: index === 28 ? 99.5 : 100, volume: 100,
  }));
  bars.push({ timestamp: 30, high: 101.3, low: 100.8, close: 101.2, volume: 200 });
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-vwap-reclaim-052', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 7_000_000, receivedAt: 7_000_000,
    payload: { timeframe: '5m', bars, quote: { bid: 101.19, ask: 101.21, mid: 101.2, observedAt: 7_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'scalp_vwap_reclaim');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-053 failed-breakout reversal is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 40 }, () => ({ high: 105, low: 95, close: 100, volume: 10 }));
  bars[38] = { high: 110, low: 100, close: 100, volume: 10 };
  bars[39] = { high: 110, low: 99, close: 104, volume: 10 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-failed-breakout-053', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 8_000_000, receivedAt: 8_000_000,
    payload: { timeframe: '5m', bars, quote: { bid: 103.9, ask: 104.1, mid: 104, observedAt: 8_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'sniper_failed_breakout_reversal');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-054 liquidity sweep reclaim is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 40 }, (_, index) => ({
    timestamp: index + 1, high: 102, low: 100, close: 101, open: 101, volume: 100,
  }));
  bars[38] = { ...bars[38], high: 101.5, low: 98, close: 100.5 };
  bars[39] = { ...bars[39], high: 102, low: 99.5, close: 101.5, volume: 200 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-sweep-reclaim-054', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 9_000_000, receivedAt: 9_000_000,
    payload: { timeframe: '15m', bars, quote: { bid: 101.6, ask: 101.7, mid: 101.65, observedAt: 9_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'sniper_liquidity_sweep_reclaim');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-055 multi-timeframe confluence is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 60 }, (_, index) => {
    const close = 100 + index;
    return { timestamp: index + 1, high: close + 1, low: close - 1, close, open: close, volume: 100 };
  });
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-mtf-confluence-055', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 10_000_000, receivedAt: 10_000_000,
    payload: { timeframe: '15m', bars, quote: { bid: 158.9, ask: 159.1, mid: 159, observedAt: 10_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'sniper_multitimeframe_confluence');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-056 support rejection is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 40 }, (_, index) => ({
    timestamp: index + 1, open: 99, high: 100, low: 98, close: 99, volume: 100,
  }));
  bars[10] = { ...bars[10], open: 99, high: 99, low: 95, close: 98 };
  bars[11] = { ...bars[11], open: 99, high: 105, low: 100, close: 101 };
  bars[39] = { ...bars[39], open: 96, high: 100, low: 94.5, close: 98 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-support-rejection-056', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 11_000_000, receivedAt: 11_000_000,
    payload: { timeframe: '1h', bars, quote: { bid: 98, ask: 98.2, mid: 98.1, observedAt: 11_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'sniper_support_resistance_rejection');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-057 volatility-compression breakout is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const closes = Array.from({ length: 40 }, () => 100);
  for (let index = 10; index < 30; index += 1) closes[index] = index % 2 === 0 ? 100 : 105;
  for (let index = 30; index < 39; index += 1) closes[index] = index % 2 === 0 ? 100 : 100.05;
  closes[39] = 108;
  const bars = closes.map((close, index) => ({
    timestamp: index + 1, high: close + 1, low: close - 1, close, open: close, volume: 100,
  }));
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-compression-breakout-057', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 12_000_000, receivedAt: 12_000_000,
    payload: { timeframe: '1h', bars, quote: { bid: 108.1, ask: 108.2, mid: 108.15, observedAt: 12_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'sniper_volatility_compression_breakout');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-058 Donchian breakout is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 60 }, (_, index) => ({
    timestamp: index + 1, high: 101, low: 99, close: 100, open: 100, volume: 100,
  }));
  bars[59] = { ...bars[59], high: 103, low: 101, close: 102 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-donchian-breakout-058', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 13_000_000, receivedAt: 13_000_000,
    payload: { timeframe: '1d', bars, quote: { bid: 102, ask: 102.2, mid: 102.1, observedAt: 13_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_donchian');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-059 high-low breakout is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 50 }, (_, index) => ({
    timestamp: index + 1, high: 101, low: 99, close: 100, open: 100, volume: 100,
  }));
  bars[49] = { ...bars[49], high: 103, low: 101, close: 102 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-high-low-breakout-059', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 14_000_000, receivedAt: 14_000_000,
    payload: { timeframe: '1d', bars, quote: { bid: 101.9, ask: 102.1, mid: 102, observedAt: 14_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_high_low');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-060 liquidity sweep is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 60 }, (_, index) => ({
    timestamp: index + 1, high: 102, low: 100, close: 101, open: 101, volume: 100,
  }));
  bars[10] = { ...bars[10], high: 101, low: 99, close: 100 };
  bars[59] = { ...bars[59], high: 101, low: 98, close: 100.5 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-liquidity-sweep-060', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 15_000_000, receivedAt: 15_000_000,
    payload: { timeframe: '1d', bars, quote: { bid: 100.4, ask: 100.6, mid: 100.5, observedAt: 15_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_liquidity_sweep');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-061 momentum acceleration is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const closes = [...Array(54).fill(100), 100, 101, 102, 103, 104.5, 106.5];
  const bars = closes.map((close, index) => ({
    timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100,
  }));
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-momentum-acceleration-061', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 16_000_000, receivedAt: 16_000_000,
    payload: { timeframe: '5m', bars, quote: { bid: 105.9, ask: 106.1, mid: 106, observedAt: 16_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_momentum_accel');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-062 range-compression release is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 60 }, (_, index) => {
    const close = index === 59 ? 100.5 : 100;
    return { timestamp: index + 1, high: index === 59 ? 101.5 : close + 1, low: close - 1, close, volume: 100 };
  });
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-range-compression-062', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 17_000_000, receivedAt: 17_000_000,
    payload: { timeframe: '15m', bars, quote: { bid: 100.4, ask: 100.6, mid: 100.5, observedAt: 17_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_range_compression');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('STRATEGY-063 support-resistance breakout is detected through its canonical surveillance runtime contract', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const bars = Array.from({ length: 60 }, (_, index) => ({
    timestamp: index + 1, high: 101, low: 99, close: 100, volume: 100,
  }));
  bars[40] = { timestamp: 41, high: 110, low: 99, close: 100.5, volume: 100 };
  bars[41] = { timestamp: 42, high: 109, low: 99, close: 100, volume: 100 };
  bars[58] = { timestamp: 59, high: 110.5, low: 99.5, close: 110, volume: 100 };
  bars[59] = { timestamp: 60, high: 110.8, low: 109.8, close: 110.2, volume: 100 };
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-sr-breakout-063', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 18_000_000, receivedAt: 18_000_000,
    payload: { timeframe: '1h', bars, quote: { bid: 110.1, ask: 110.3, mid: 110.2, observedAt: 18_000_000, maxAge: 60_000 } },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_sr');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});

test('a strategy-specific signal is dispatched through the canonical runtime and cannot authorize execution', async () => {
  const runtime = createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
    organization: {
      organizationId: 'stratagem',
      positions: [{
        id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null,
        jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'],
      }],
    },
    contextSources: [{
      id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true,
      text: 'No authority bypass.', positionIds: [], jurisdictions: [],
    }],
    countTokens: (text) => text.length,
  });
  const series = [
    ...Array.from({ length: 59 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 })),
    { timestamp: 60, high: 112, low: 100, close: 111, volume: 10 },
  ];
  const alerts = await runtime.ingestSurveillanceEvent('strategy-engineer', 'trading:research', {
    id: 'runtime-donchian-1', kind: 'CANDLE', instrument: 'TEST',
    occurredAt: 3_000_000, receivedAt: 3_000_000,
    payload: { timeframe: '1d', bars: series, quote: quote(3_000_000, 111) },
  });
  const target = alerts.find((alert) => alert.strategyId === 'strat_breakout_donchian');
  assert.ok(target);
  assert.equal(target.state, 'TRIGGERED');
  assert.equal(target.executionAuthorized, false);
});
