import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime, createHpccRuntimeFromConfig } from '../core/application/runtime.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';
import { STRATEGY_001_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/adaptive-moving-averages-contract.ts';
import { STRATEGY_002_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/breakout-continuation-contract.ts';

const organization = {
  organizationId: 'stratagem',
  positions: [
    { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: 'owner', jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};
const sources = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Preserve owner restrictions.', positionIds: [], jurisdictions: [] },
  { id: 'engineering', version: '2', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Engineering context.', positionIds: ['engineer'], jurisdictions: ['hpcc'] },
];
const tokenCount = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

test('runtime compiles task context only for a registered position and its jurisdiction', () => {
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount });
  const result = runtime.compileAssignment({
    id: 'task-1', positionId: 'engineer', jurisdiction: 'hpcc',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  });
  assert.deepEqual(result.included.map((item) => item.id), ['owner-rules', 'engineering']);
  assert.equal(result.compilerVersion, 'hpcc-context-v1');
  const health = runtime.health();
  assert.equal(health.status, 'DEGRADED');
  assert.equal(health.tradingReady, false);
  assert.equal(health.checks.contextCompilation, 'READY');
  assert.equal(health.checks.persistence, 'BLOCKED');
  assert.equal(health.checks.marketData, 'BLOCKED');
  assert.equal(health.checks.brokerage, 'BLOCKED');
});

test('canonical runtime compilation includes approved context scoped to an ancestor position', () => {
  const ancestorSource = {
    id: 'ancestor-governance', version: '1', layer: 0, authority: 'APPROVED' as const, required: true,
    text: 'Inherited restriction from owner.', positionIds: ['owner'], jurisdictions: ['org:all'],
  };
  const runtime = createHpccRuntime({ organization, contextSources: [ancestorSource], countTokens: tokenCount });
  const compiled = runtime.compileAssignment({
    id: 'child-task', positionId: 'engineer', jurisdiction: 'hpcc',
    requiredSourceIds: [], tokenBudget: 32,
  });
  assert.ok(compiled.included.some((item) => item.id === 'ancestor-governance' && item.inherited));
  assert.deepEqual(compiled.manifest.lineage, ['owner', 'engineer']);
});
test('runtime rejects assignment jurisdiction not granted to the registered position', () => {
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount });
  assert.throws(() => runtime.compileAssignment({
    id: 'task-2', positionId: 'engineer', jurisdiction: 'trading',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  }), /jurisdiction/i);
});

test('runtime refuses to initialize an invalid organization graph', () => {
  const invalid = { ...organization, positions: [...organization.positions, { ...organization.positions[1] }] };
  assert.throws(() => createHpccRuntime({ organization: invalid, contextSources: sources, countTokens: tokenCount }), /invalid organization/i);
});

test('runtime bootstraps from a validated configuration envelope', () => {
  const runtime = createHpccRuntimeFromConfig({ tenantId: 'stratagem', organization, contextSources: sources }, tokenCount);
  assert.equal(runtime.health().organizationId, 'stratagem');
});

test('runtime routes authorized market events through the ASSE detector and emits non-authorizing alert', async () => {
  const authorizedOrganization = {
    ...organization,
    positions: organization.positions.map((position) => position.id === 'engineer'
      ? { ...position, capabilities: ['context:compile', 'strategy:evaluate'] }
      : position),
  };
  const runtime = createHpccRuntime({
    organization: authorizedOrganization, contextSources: sources, countTokens: tokenCount,
    runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillance: { maxEvents: 10, contracts: [STRATEGY_001_SURVEILLANCE_CONTRACT] },
  });
  const bars = Array.from({ length: 60 }, (_, index) => {
    const close = 100 + index;
    return { timestamp: index * 60_000, high: close + 1, low: close - 1, close, volume: 100 };
  });
  const now = Date.now();
  const alerts = await runtime.ingestSurveillanceEvent('engineer', 'hpcc', {
    id: 'candle-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: { timeframe: '1d', bars, quote: { bid: 158.9, ask: 159.1, observedAt: now, maxAge: 60_000 } },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'adv_adaptive_moving_averages');
  assert.equal(alerts[0].executionAuthorized, false);
  await assert.rejects(() => runtime.ingestSurveillanceEvent('engineer', 'trading', {
    id: 'candle-2', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now, payload: { timeframe: '1d', bars, quote: { bid: 159, ask: 160, observedAt: now, maxAge: 60_000 } },
  }), /jurisdiction/);
});
test('runtime recovers journaled market events into a fresh surveillance engine', async () => {
  const events: Array<{ id: string; kind: 'CANDLE'; instrument: string; occurredAt: number; receivedAt: number; payload: Readonly<Record<string, unknown>> }> = [];
  const journal = {
    async append(_tenant: string, event: typeof events[number]) { if (events.some((item) => item.id === event.id)) return false; events.push(event); return true; },
    async replay(_tenant: string) { return [...events]; },
    async replayPage(_tenant: string, cursor: { occurredAt: number; eventId: string } | undefined, limit: number) {
      const after = cursor ? events.filter((item) => item.occurredAt > cursor.occurredAt || item.occurredAt === cursor.occurredAt && item.id > cursor.eventId) : events;
      const page = after.slice(0, limit);
      const hasMore = after.length > limit;
      const last = page.at(-1);
      return { events: page, nextCursor: hasMore && last ? { occurredAt: last.occurredAt, eventId: last.id } : null };
    },
  };
  const authorizedOrganization = { ...organization, positions: organization.positions.map((position) => position.id === 'engineer' ? { ...position, capabilities: ['strategy:evaluate'] } : position) };
  const bars = Array.from({ length: 60 }, (_, index) => { const close = 100 + index; return { timestamp: index * 60_000, high: close + 1, low: close - 1, close, volume: 100 }; });
  const now = Date.now();
  const event = { id: 'recovery-candle', kind: 'CANDLE' as const, instrument: 'TEST', occurredAt: now, receivedAt: now, payload: { timeframe: '1d', bars, quote: { bid: 158.9, ask: 159.1, observedAt: now, maxAge: 60_000 } } };
  const first = createHpccRuntime({ organization: authorizedOrganization, contextSources: sources, countTokens: tokenCount, runtimeServices: ASSE_RUNTIME_SERVICES, surveillanceJournal: journal, surveillance: { maxEvents: 10, contracts: [STRATEGY_001_SURVEILLANCE_CONTRACT, STRATEGY_002_SURVEILLANCE_CONTRACT] } });
  assert.equal((await first.ingestSurveillanceEvent('engineer', 'hpcc', event)).length, 2);
  const restarted = createHpccRuntime({ organization: authorizedOrganization, contextSources: sources, countTokens: tokenCount, runtimeServices: ASSE_RUNTIME_SERVICES, surveillanceJournal: journal, surveillance: { maxEvents: 10, contracts: [STRATEGY_001_SURVEILLANCE_CONTRACT, STRATEGY_002_SURVEILLANCE_CONTRACT] } });
  assert.deepEqual(await restarted.recoverSurveillance('engineer', 'hpcc'), { replayed: 1, alerts: 2 });
  assert.deepEqual(await restarted.recoverSurveillance('engineer', 'hpcc'), { replayed: 1, alerts: 0 });
});

test('runtime rejects a surveillance replay cursor that does not advance', async () => {
  let calls = 0;
  const stuckCursor = { occurredAt: 10, eventId: 'event-1' };
  const runtime = createHpccRuntime({
    organization: {
      ...organization,
      positions: organization.positions.map((position) => position.id === 'engineer'
        ? { ...position, capabilities: ['context:compile', 'strategy:evaluate'] }
        : position),
    },
    contextSources: sources,
    countTokens: tokenCount,
    runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillanceJournal: {
      async append() { return true; },
      async replay() { return []; },
      async replayPage() {
        calls += 1;
        if (calls > 2) throw new Error('recovery loop did not stop');
        return {
          events: [{ id: 'event-1', kind: 'CANDLE' as const, instrument: 'TEST', occurredAt: 10, receivedAt: 10, payload: {} }],
          nextCursor: stuckCursor,
        };
      },
    },
  });
  await assert.rejects(() => runtime.recoverSurveillance('engineer', 'hpcc'), /does not advance beyond cursor/);
  assert.equal(calls, 2);
});

test('runtime persists the compiled context manifest before reporting the assignment prepared', async () => {
  const writes: Array<{ record: unknown; version: number | null }> = [];
  const stateStore = {
    async save(record: { tenantId: string; namespace: string; id: string; payload: unknown }, expectedVersion: number | null) {
      writes.push({ record, version: expectedVersion });
      return { tenantId: record.tenantId, namespace: record.namespace, id: record.id, payload: record.payload, version: 1 };
    },
  };
  const runtime = createHpccRuntime({ organization, contextSources: sources, countTokens: tokenCount, stateStore });
  const result = await runtime.compileAndPersistAssignment({
    id: 'task-persisted', positionId: 'engineer', jurisdiction: 'hpcc',
    requiredSourceIds: ['engineering'], tokenBudget: 32,
  });
  assert.equal(result.context.included.length, 2);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].version, null);
  assert.equal((writes[0].record as { namespace: string }).namespace, 'assignments');
  assert.equal((writes[0].record as { id: string }).id, 'task-persisted');
});
