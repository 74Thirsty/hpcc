import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SURVEILLANCE_CONTRACTS } from '../core/trading/strategies/surveillance-registry.ts';
import {
  ContractDerivedFeatureGraph,
  type FeatureContribution,
} from '../core/trading/surveillance-feature-graph.ts';
import { averageTrueRange, simpleMovingAverage } from '../core/trading/indicators.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';
import type { SurveillanceEvent } from '../core/trading/surveillance.ts';
import type { SurveillanceEventJournal, ReplayCursor, SurveillanceReplayPage } from '../core/trading/surveillance-journal.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';

const bars = Array.from({ length: 40 }, (_, index) => ({
  timestamp: (index + 1) * 60_000,
  high: 101 + index,
  low: 99 + index,
  close: 100 + index,
  volume: 100 + index * 2,
}));
const quote = (observedAt: number) => ({ bid: 139.8, ask: 140.2, observedAt, maxAge: 60_000 });

const candleEvent = (id: string, occurredAt: number, payload: Record<string, unknown> = {}): SurveillanceEvent => ({
  id, kind: 'CANDLE', instrument: 'TEST', occurredAt, receivedAt: occurredAt,
  payload: { timeframe: '1h', bars, quote: quote(occurredAt), ...payload },
});

test('derives the shared feature graph from all 101 surveillance contracts', () => {
  const graph = new ContractDerivedFeatureGraph(CANONICAL_SURVEILLANCE_CONTRACTS);
  const described = graph.describe();
  assert.equal(described.contracts, 101);
  const dependencyFeatures = [...graph.descriptors()].map((entry) => entry.featureId);
  const expected = new Set(CANONICAL_SURVEILLANCE_CONTRACTS.flatMap((contract) => contract.dependencies));
  assert.deepEqual(new Set(dependencyFeatures), expected);
  assert.equal(described.external + described.computed, expected.size);

  for (const featureId of ['quote.mid', 'indicator.atr', 'indicator.bollinger', 'indicator.sma']) {
    const descriptor = graph.descriptor(featureId);
    assert.equal(descriptor?.source, 'computed');
    assert.ok((descriptor?.strategyIds.length ?? 0) > 1, `${featureId} should be shared across contracts`);
  }
  for (const featureId of ['options.chain', 'orderbook.depth', 'cross_asset']) {
    assert.equal(graph.descriptor(featureId)?.source, 'external');
  }
  assert.deepEqual(
    graph.dependenciesForContract('adv_adaptive_moving_averages'),
    ['atr.14', 'candle.close', 'kama.10.2.30', 'quote.mid'],
  );
});

test('computes shared indicators once per update and reuses cached features across partial updates', () => {
  let clock = 20_000;
  const calls: string[] = [];
  const contributions: Record<string, FeatureContribution> = {
    'indicator.sma': {
      dependsOn: ['bars'],
      calculate: (inputs) => {
        calls.push('sma');
        const rows = inputs.bars as Array<{ close: number }>;
        return { period: 20, value: simpleMovingAverage(rows.map((row) => row.close), 20).at(-1) ?? null };
      },
    },
    'indicator.ema': {
      dependsOn: ['bars'],
      calculate: () => { calls.push('ema'); return { period: 20, value: 140 }; },
    },
  };
  const graph = new ContractDerivedFeatureGraph(CANONICAL_SURVEILLANCE_CONTRACTS, { contributions, clock: () => clock });
  const first = graph.updateFromEvent(candleEvent('e-1', 10_000));
  assert.equal(first.accepted, true);
  if (!first.accepted) return;
  assert.equal(first.scopeId, 'TEST:1h');
  assert.equal(calls.filter((call) => call === 'sma').length, 1);
  assert.equal(calls.filter((call) => call === 'ema').length, 1);
  assert.ok(first.recalculated.includes('quote.mid'));
  assert.ok(first.recalculated.includes('indicator.atr'));
  assert.equal(first.values.get('quote.mid'), 140);
  assert.equal(first.values.get('candle.close'), 139);
  const provenance = first.provenance.get('indicator.atr');
  assert.equal(provenance?.sourceEventId, 'e-1');
  assert.equal(provenance?.occurredAt, 10_000);
  assert.equal(provenance?.computedAt, 20_000);
  assert.deepEqual(provenance?.dependencies, ['bars']);
  assert.ok(provenance?.lineage.includes('indicator.atr'));

  clock = 20_100;
  const quoteOnly: SurveillanceEvent = {
    id: 'e-2', kind: 'QUOTE', instrument: 'TEST', occurredAt: 10_100, receivedAt: 10_100,
    payload: { timeframe: '1h', quote: { bid: 141, ask: 143, observedAt: 10_100, maxAge: 60_000 } },
  };
  const second = graph.updateFromEvent(quoteOnly);
  assert.equal(second.accepted, true);
  if (!second.accepted) return;
  assert.deepEqual(second.recalculated, ['quote.mid']);
  assert.equal(second.values.get('quote.mid'), 142);
  assert.equal(second.values.get('candle.close'), 139);
  assert.equal(calls.filter((call) => call === 'sma').length, 1);
});

test('matches deterministic indicator references and enforces freshness/invalidation', () => {
  let clock = 30_000;
  const graph = new ContractDerivedFeatureGraph(CANONICAL_SURVEILLANCE_CONTRACTS, { clock: () => clock });
  const update = graph.updateFromEvent(candleEvent('e-1', 10_000));
  assert.equal(update.accepted, true);
  if (!update.accepted) return;
  const closes = bars.map((bar) => bar.close);
  assert.deepEqual(update.values.get('candle.close'), closes.at(-1));
  assert.deepEqual(update.values.get('indicator.atr'), { period: 14, value: averageTrueRange(bars, 14) });
  assert.deepEqual(update.values.get('indicator.sma'), { period: 20, value: simpleMovingAverage(closes, 20).at(-1) });
  assert.ok((update.values.get('indicator.rsi') as { value: number | null }).value !== null);

  const fresh = graph.read('TEST:1h', 'quote.mid', { now: 10_500, maxAgeMs: 1_000 });
  assert.equal(fresh.ok, true);
  const stale = graph.read('TEST:1h', 'quote.mid', { now: 11_500, maxAgeMs: 1_000 });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.reason, 'stale_feature');

  const invalidated = graph.invalidate('TEST:1h', ['indicator.atr'], 'indicator invalidated');
  assert.ok(invalidated.invalidated.includes('indicator.atr'));
  const missing = graph.read('TEST:1h', 'indicator.atr', { now: 10_600 });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.reason, 'feature_invalidated');

  const barsOnly: SurveillanceEvent = {
    id: 'e-2', kind: 'CANDLE', instrument: 'TEST', occurredAt: 10_200, receivedAt: 10_200,
    payload: { timeframe: '1h', bars },
  };
  const recomputed = graph.updateFromEvent(barsOnly);
  assert.equal(recomputed.accepted, true);
  assert.equal(graph.read('TEST:1h', 'indicator.atr', { now: 10_600 }).ok, true);
  assert.equal(graph.read('TEST:1h', 'quote.mid', { now: 10_600 }).ok, true);
});

test('isolates instrument/timeframe scopes and rejects duplicate or out-of-order events', () => {
  const graph = new ContractDerivedFeatureGraph(CANONICAL_SURVEILLANCE_CONTRACTS, { clock: () => 40_000 });
  const daily = graph.updateFromEvent({ ...candleEvent('e-daily', 10_000), payload: { timeframe: '1d', bars, quote: quote(9_950) } });
  assert.equal(daily.accepted, true);
  const fiveMinute = graph.updateFromEvent({ ...candleEvent('e-5m', 10_000), payload: { timeframe: '5m', bars, quote: { bid: 200, ask: 202, observedAt: 10_000, maxAge: 60_000 } } });
  assert.equal(fiveMinute.accepted, true);
  if (!daily.accepted || !fiveMinute.accepted) return;
  assert.equal(daily.scopeId, 'TEST:1d');
  assert.equal(fiveMinute.scopeId, 'TEST:5m');
  assert.equal(daily.values.get('quote.mid'), 140);
  assert.equal(fiveMinute.values.get('quote.mid'), 201);

  graph.invalidate('TEST:1d', ['bars'], 'daily invalidated');
  assert.equal(graph.read('TEST:1d', 'indicator.atr', { now: 10_100 }).ok, false);
  assert.equal(graph.read('TEST:5m', 'indicator.atr', { now: 10_100 }).ok, true);

  const duplicate = graph.updateFromEvent({ ...candleEvent('e-5m', 10_000), payload: { timeframe: '5m', bars, quote: quote(9_950) } });
  assert.equal(duplicate.accepted, false);
  if (!duplicate.accepted) assert.equal(duplicate.reason, 'duplicate_event');
  const older = graph.updateFromEvent({ ...candleEvent('e-old', 9_000), payload: { timeframe: '5m', bars, quote: quote(9_000) } });
  assert.equal(older.accepted, false);
  if (!older.accepted) assert.equal(older.reason, 'out_of_order_event');
});

test('rejects stale or malformed payload sources without serving contaminated features', () => {
  const graph = new ContractDerivedFeatureGraph(CANONICAL_SURVEILLANCE_CONTRACTS, { clock: () => 50_000 });
  const initial = graph.updateFromEvent(candleEvent('e-1', 10_000));
  assert.equal(initial.accepted, true);
  assert.equal(graph.read('TEST:1h', 'quote.mid', { now: 10_100 }).ok, true);

  const staleQuote = graph.updateFromEvent({
    ...candleEvent('e-2', 20_000),
    payload: { timeframe: '1h', quote: { bid: 1, ask: 2, observedAt: 10_000, maxAge: 1_000 } },
  });
  assert.equal(staleQuote.accepted, true);
  if (!staleQuote.accepted) return;
  assert.ok(staleQuote.invalidated.includes('quote.mid'));
  assert.equal(graph.read('TEST:1h', 'quote.mid', { now: 20_100 }).ok, false);
  assert.equal(graph.read('TEST:1h', 'indicator.atr', { now: 20_100 }).ok, true);

  const malformed = graph.updateFromEvent({
    ...candleEvent('e-3', 30_000),
    payload: { timeframe: '1h', bars: [{ high: 1, low: 2, close: -1 }] },
  });
  assert.equal(malformed.accepted, true);
  if (!malformed.accepted) return;
  assert.ok(malformed.invalidated.includes('indicator.atr'));
  assert.equal(graph.read('TEST:1h', 'indicator.atr', { now: 30_100 }).ok, false);
  assert.equal(graph.read('TEST:1h', 'candle.close', { now: 30_100 }).ok, false);
});

class Journal implements SurveillanceEventJournal {
  readonly events: SurveillanceEvent[] = [];
  async append(_tenantId: string, event: SurveillanceEvent): Promise<boolean> {
    if (this.events.some((entry) => entry.id === event.id)) return false;
    this.events.push(event);
    return true;
  }
  async replay(): Promise<readonly SurveillanceEvent[]> { return this.events.slice(); }
  async replayPage(_tenantId: string, cursor: ReplayCursor | undefined, limit: number): Promise<SurveillanceReplayPage> {
    const events = this.events.slice().sort((left, right) => left.occurredAt - right.occurredAt || left.id.localeCompare(right.id))
      .filter((entry) => cursor === undefined || entry.occurredAt > cursor.occurredAt || entry.occurredAt === cursor.occurredAt && entry.id > cursor.eventId)
      .slice(0, limit);
    const last = events.at(-1);
    const remaining = this.events.length > events.length;
    return { events, nextCursor: remaining && last ? { occurredAt: last.occurredAt, eventId: last.id } : null };
  }
}

test('canonical runtime updates, reads and invalidates contract-derived features with authorization', async () => {
  const journal = new Journal();
  const organization = {
    organizationId: 'org',
    positions: [{
      id: 'feature-agent', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
      capabilities: ['strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage'],
    }],
  };
  const runtime = createHpccRuntime({
    organization, tenantId: 'tenant-a', contextSources: [], countTokens: () => 0, runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillanceJournal: journal, surveillance: { contracts: CANONICAL_SURVEILLANCE_CONTRACTS, maxEvents: 10 },
  });
  const diagnostics = runtime.featureGraphDiagnostics('feature-agent', 'trading');
  assert.equal(diagnostics.contracts, 101);
  assert.ok(diagnostics.computed >= 10);

  await runtime.ingestSurveillanceEvent('feature-agent', 'trading', candleEvent('e-1', 10_000));
  const read = runtime.readSurveillanceFeature('feature-agent', 'trading', 'TEST:1h', 'quote.mid', { now: 10_100, maxAgeMs: 1_000 });
  assert.equal(read.ok, true);
  if (read.ok) assert.equal(read.value, 140);
  const snapshot = runtime.surveillanceFeatureSnapshot('feature-agent', 'trading', 'TEST:1h');
  assert.equal(snapshot.values['candle.close'], 139);
  assert.ok(snapshot.provenance['indicator.atr']);

  const invalidated = runtime.invalidateSurveillanceFeature('feature-agent', 'trading', 'TEST:1h', ['quote.mid'], 'manual invalidate');
  assert.deepEqual(invalidated.invalidated, ['quote.mid']);
  assert.equal(runtime.readSurveillanceFeature('feature-agent', 'trading', 'TEST:1h', 'quote.mid', { now: 10_100 }).ok, false);

  const recovered = createHpccRuntime({
    organization, tenantId: 'tenant-a', contextSources: [], countTokens: () => 0, runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillanceJournal: journal, surveillance: { contracts: CANONICAL_SURVEILLANCE_CONTRACTS, maxEvents: 10 },
  });
  const replay = await recovered.recoverSurveillance('feature-agent', 'trading');
  assert.equal(replay.replayed, 1);
  const replayed = recovered.readSurveillanceFeature('feature-agent', 'trading', 'TEST:1h', 'candle.close', { now: 10_100 });
  assert.equal(replayed.ok, true);
  if (replayed.ok) assert.equal(replayed.value, 139);

  const denied = createHpccRuntime({
    organization: { organizationId: 'org', positions: [{ ...organization.positions[0], capabilities: ['strategy:evaluate'] }] },
    contextSources: [], countTokens: () => 0,
  });
  assert.throws(() => denied.readSurveillanceFeature('feature-agent', 'trading', 'TEST:1h', 'quote.mid'), /capability|scope/i);
  assert.throws(() => denied.featureGraphDiagnostics('feature-agent', 'trading'), /capability|scope/i);
});
