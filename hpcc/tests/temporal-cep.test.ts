import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TemporalSequenceEngine,
  type TemporalSequencePattern,
} from '../core/trading/temporal-cep.ts';
import type { SurveillanceEvent } from '../core/trading/surveillance.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';

const price = (id: string, occurredAt: number, close: number, instrument = 'TEST'): SurveillanceEvent => ({
  id, kind: 'PRICE', instrument, occurredAt, receivedAt: occurredAt,
  sequence: occurredAt, payload: { close },
});

const volume = (id: string, occurredAt: number, value: number, instrument = 'TEST'): SurveillanceEvent => ({
  id, kind: 'VOLUME', instrument, occurredAt, receivedAt: occurredAt,
  sequence: occurredAt, payload: { volume: value },
});

function breakoutPattern(overrides: Partial<TemporalSequencePattern> = {}): TemporalSequencePattern {
  return {
    patternId: 'breakout-confirmation',
    strategyId: 'strategy-breakout',
    version: '1.0.0',
    maxSpanMs: 500,
    expiresAfterMs: 2_000,
    steps: [
      { id: 'signal', eventKinds: ['PRICE'], predicate: (event) => Number(event.payload.close) > 10 },
      { id: 'confirmation', eventKinds: ['VOLUME'], predicate: (event) => Number(event.payload.volume) > 100 },
    ],
    ...overrides,
  };
}

test('matches an ordered temporal sequence with exact event attribution and non-authorizing evidence', () => {
  const engine = new TemporalSequenceEngine({ patterns: [breakoutPattern()], maxEvents: 10 });
  assert.deepEqual(engine.ingest(price('p1', 100, 11)), []);
  const first = engine.ingest(volume('v1', 250, 200));
  assert.equal(first.length, 1);
  const match = first[0]!;
  assert.equal(match.patternId, 'breakout-confirmation');
  assert.equal(match.strategyId, 'strategy-breakout');
  assert.equal(match.strategyVersion, '1.0.0');
  assert.equal(match.instrument, 'TEST');
  assert.equal(match.reason, 'sequence_completed');
  assert.equal(match.executionAuthorized, false);
  assert.equal(match.startedAt, 100);
  assert.equal(match.completedAt, 250);
  assert.equal(match.expiresAt, 2_250);
  assert.deepEqual(match.eventIds, ['p1', 'v1']);
  assert.deepEqual(match.steps.map((step) => [step.stepId, step.eventId, step.occurredAt]), [
    ['signal', 'p1', 100], ['confirmation', 'v1', 250],
  ]);
  assert.equal(match.evidence.patternId, 'breakout-confirmation');
  assert.deepEqual(engine.snapshot(), {
    processedEvents: 2, duplicateEvents: 0, outOfOrderEvents: 0,
    activeSequences: 0, completedMatches: 1, expiredSequences: 0, invalidatedSequences: 0,
  });

  assert.deepEqual(engine.ingest(volume('v1', 250, 200)), []);
  assert.equal(engine.snapshot().duplicateEvents, 1);
  assert.equal(engine.snapshot().completedMatches, 1);
});

test('rejects out-of-order and duplicate events while keeping instruments isolated and predicates selective', () => {
  const handedOff: SurveillanceEvent[] = [];
  const engine = new TemporalSequenceEngine({
    patterns: [breakoutPattern()], maxEvents: 10,
    onOutOfOrder: (event) => handedOff.push(event),
  });
  engine.ingest(price('p1', 100, 11));
  assert.deepEqual(engine.ingest(volume('v-old', 90, 200)), []);
  assert.deepEqual(handedOff.map((event) => event.id), ['v-old']);
  assert.equal(engine.snapshot().outOfOrderEvents, 1);

  assert.deepEqual(engine.ingest(price('p-low', 150, 5)), []);
  assert.equal(engine.snapshot().activeSequences, 1);
  assert.deepEqual(engine.ingest(volume('v-low', 200, 50)), []);
  assert.equal(engine.snapshot().activeSequences, 1);

  assert.deepEqual(engine.ingest(price('other-price', 210, 12, 'OTHER')), []);
  assert.equal(engine.snapshot().activeSequences, 2);
  const [match] = engine.ingest(volume('v1', 220, 200));
  assert.equal(match?.instrument, 'TEST');
  assert.deepEqual(match?.eventIds, ['p1', 'v1']);
  assert.equal(engine.snapshot().activeSequences, 1);
});

test('expires stale partial sequences by span and can proactively expire or invalidate partial setups', () => {
  const engine = new TemporalSequenceEngine({ patterns: [breakoutPattern()], maxEvents: 20 });
  engine.ingest(price('p1', 100, 11));
  assert.deepEqual(engine.ingest(volume('v-late', 700, 200)), []);
  assert.equal(engine.snapshot().expiredSequences, 1);
  assert.equal(engine.snapshot().completedMatches, 0);
  assert.equal(engine.snapshot().activeSequences, 0);

  engine.ingest(price('p2', 800, 12));
  engine.ingest(price('p3', 900, 13));
  const [match] = engine.ingest(volume('v2', 950, 300));
  assert.deepEqual(match?.eventIds, ['p3', 'v2']);

  engine.ingest(price('p4', 1_000, 14));
  assert.equal(engine.invalidate({ patternId: 'breakout-confirmation', instrument: 'TEST' }), 1);
  assert.equal(engine.snapshot().invalidatedSequences, 1);
  assert.equal(engine.snapshot().activeSequences, 0);
  assert.deepEqual(engine.ingest(volume('v-after-invalidate', 1_100, 300)), []);

  engine.ingest(price('p5', 1_200, 15));
  assert.equal(engine.expire(1_800), 1);
  assert.equal(engine.snapshot().expiredSequences, 2);
});

test('validates patterns, events and bounded event capacity', () => {
  assert.throws(() => new TemporalSequenceEngine({ patterns: [], maxEvents: 0 }), /maxEvents/i);
  assert.throws(() => new TemporalSequenceEngine({ patterns: [breakoutPattern({ steps: [breakoutPattern().steps[0]!] })], maxEvents: 1 }), /two steps/i);
  assert.throws(() => new TemporalSequenceEngine({
    patterns: [breakoutPattern({
      steps: [
        { id: 'same', eventKinds: ['PRICE'] },
        { id: 'same', eventKinds: ['VOLUME'] },
      ],
    })],
    maxEvents: 1,
  }), /duplicate/i);
  assert.throws(() => new TemporalSequenceEngine({ patterns: [breakoutPattern(), breakoutPattern()], maxEvents: 10 }), /unique/i);
  const engine = new TemporalSequenceEngine({ patterns: [breakoutPattern()], maxEvents: 1 });
  assert.throws(() => engine.ingest({ ...price('bad', 100, 11), receivedAt: 0 }), /timestamps/i);
  assert.throws(() => new TemporalSequenceEngine({ patterns: [breakoutPattern({ maxSpanMs: 0 })], maxEvents: 1 }), /span|invalid/i);

  const bounded = new TemporalSequenceEngine({ patterns: [breakoutPattern()], maxEvents: 1 });
  bounded.ingest(price('one', 100, 11));
  assert.throws(() => bounded.ingest(price('two', 150, 12)), /backpressure/i);
});

test('runtime ingests, journals, recovers and expires temporal sequence matches as non-authorizing alerts', async () => {
  const { createHpccRuntime } = await import('../core/application/runtime.ts');
  const { InMemoryStrategyAlertRepository } = await import('../core/trading/alert-lifecycle.ts');
  const events: SurveillanceEvent[] = [];
  const journal = {
    async append(_tenant: string, event: SurveillanceEvent) {
      if (events.some((entry) => entry.id === event.id)) return false;
      events.push(event);
      return true;
    },
    async replay() { return events.slice(); },
    async replayPage(_tenant: string, cursor: { occurredAt: number; eventId: string } | undefined, limit: number) {
      const ordered = events.slice().sort((left, right) => left.occurredAt - right.occurredAt || left.id.localeCompare(right.id));
      const start = cursor ? ordered.findIndex((entry) => entry.occurredAt > cursor.occurredAt || entry.occurredAt === cursor.occurredAt && entry.id > cursor.eventId) : 0;
      const page = start === -1 ? [] : ordered.slice(start, start + limit);
      const last = page.at(-1);
      return {
        events: page,
        nextCursor: last && (start === -1 ? 0 : start) + limit < ordered.length ? { occurredAt: last.occurredAt, eventId: last.id } : null,
      };
    },
  };
  const organization = {
    organizationId: 'stratagem',
    positions: [
      { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
      {
        id: 'trader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'],
        capabilities: ['strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage'],
      },
      {
        id: 'viewer', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'],
        capabilities: ['strategy:surveillance:read'],
      },
    ],
  };
  const contracts = [{
    strategyId: 'strategy-passive', version: '1.0.0', eventKinds: ['PRICE', 'VOLUME'] as const,
    dependencies: ['close'], evaluate: () => undefined,
  }];
  const alerts = new InMemoryStrategyAlertRepository();
  const makeRuntime = () => createHpccRuntime({
    tenantId: 'tenant-a',
    organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.split(/\s+/).length,
    runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillance: { contracts, maxEvents: 20 },
    sequencePatterns: [breakoutPattern()],
    strategyAlerts: alerts,
    surveillanceJournal: journal,
  });
  const runtime = makeRuntime();
  assert.equal((await runtime.ingestSurveillanceEvent('trader', 'trading', price('seq-p1', 100, 11))).length, 0);
  const emitted = await runtime.ingestSurveillanceEvent('trader', 'trading', volume('seq-v1', 250, 200));
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0]!.alertId, 'sequence:breakout-confirmation:TEST:seq-v1');
  assert.equal(emitted[0]!.strategyId, 'strategy-breakout');
  assert.equal(emitted[0]!.state, 'TRIGGERED');
  assert.equal(emitted[0]!.reason, 'sequence:breakout-confirmation');
  assert.equal(emitted[0]!.executionAuthorized, false);
  assert.deepEqual((emitted[0]!.evidence as { eventIds?: readonly string[] }).eventIds, ['seq-p1', 'seq-v1']);

  const active = await runtime.listActiveAlerts('trader', 'trading');
  assert.equal(active.length, 1);
  assert.equal(active[0]!.alertId, emitted[0]!.alertId);

  const restarted = makeRuntime();
  assert.equal(await restarted.temporalCepSnapshot('trader', 'trading').then((snapshot) => snapshot.completedMatches), 0);
  await restarted.recoverSurveillance('trader', 'trading');
  const restartedSnapshot = await restarted.temporalCepSnapshot('trader', 'trading');
  assert.equal(restartedSnapshot.completedMatches, 1);
  assert.equal((await restarted.listActiveAlerts('trader', 'trading')).length, 1);
  assert.equal(restartedSnapshot.executionAuthorized, false);

  await restarted.ingestSurveillanceEvent('trader', 'trading', price('partial-1', 300, 11));
  assert.throws(() => restarted.invalidateTemporalSequences(
    'viewer', 'trading', { patternId: 'breakout-confirmation', instrument: 'TEST' },
  ), /surveillance management scope/i);
  assert.equal(restarted.invalidateTemporalSequences(
    'trader', 'trading', { patternId: 'breakout-confirmation', instrument: 'TEST' }, 'setup invalidated',
  ), 1);
  assert.equal((await restarted.temporalCepSnapshot('trader', 'trading')).invalidatedSequences, 1);

  const latePattern: TemporalSequencePattern = {
    patternId: 'registered-late',
    strategyId: 'strategy-late',
    version: '1.0.0',
    maxSpanMs: 1_000,
    steps: [
      { id: 'first', eventKinds: ['PRICE'] },
      { id: 'second', eventKinds: ['PRICE'] },
    ],
  };
  assert.throws(() => restarted.registerTemporalSequencePattern(
    'viewer', 'trading', latePattern,
  ), /surveillance management scope/i);
  restarted.registerTemporalSequencePattern('trader', 'trading', latePattern);
  assert.throws(() => restarted.registerTemporalSequencePattern(
    'trader', 'trading', latePattern,
  ), /unique/);
  assert.equal((await restarted.ingestSurveillanceEvent('trader', 'trading', price('late-1', 500, 11))).length, 0);
  const lateAlerts = await restarted.ingestSurveillanceEvent('trader', 'trading', price('late-2', 600, 12));
  assert.equal(lateAlerts.length, 1);
  assert.equal(lateAlerts[0]!.alertId, 'sequence:registered-late:TEST:late-2');
});
