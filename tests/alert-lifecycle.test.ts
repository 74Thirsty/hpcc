import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  InMemoryStrategyAlertRepository,
  PostgresStrategyAlertRepository,
  StrategyAlertLifecycle,
  compareAlertPriority,
  type StrategyAlertRecord,
} from '../core/trading/alert-lifecycle.ts';
import { StateConflictError } from '../core/persistence/state-store.ts';
import type { StrategyAlert } from '../core/trading/surveillance.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';
import type { SurveillanceEventJournal, ReplayCursor, SurveillanceReplayPage } from '../core/trading/surveillance-journal.ts';
import type { DetectionContract, SurveillanceEvent } from '../core/trading/surveillance.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';

const alert = (overrides: Partial<StrategyAlert> = {}): StrategyAlert => ({
  alertId: 'strategy-a:TEST:e-1',
  strategyId: 'strategy-a',
  strategyVersion: '1.0.0',
  instrument: 'TEST',
  eventId: 'e-1',
  detectedAt: 1_000,
  state: 'TRIGGERED',
  reason: 'condition met',
  expiresAt: 2_000,
  evidence: { close: 12 },
  executionAuthorized: false,
  ...overrides,
});

test('records alerts idempotently with correlation, priority and independent evidence', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const lifecycle = new StrategyAlertLifecycle({ repository });
  const first = await lifecycle.record('tenant-a', alert());
  assert.equal(first.created, true);
  assert.equal(first.record.tenantId, 'tenant-a');
  assert.equal(first.record.version, 1);
  assert.equal(first.record.correlationId, 'strategy-a:TEST');
  assert.equal(first.record.executionAuthorized, false);
  assert.deepEqual(first.record.transitions, [{ state: 'TRIGGERED', reason: 'condition met', at: 1_000 }]);

  const duplicate = await lifecycle.record('tenant-a', alert({ evidence: { close: 999 } }));
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.version, 1);
  assert.deepEqual(duplicate.record.evidence, { close: 12 });

  const otherStrategy = await lifecycle.record('tenant-a', alert({
    alertId: 'strategy-b:TEST:e-2', strategyId: 'strategy-b', eventId: 'e-2', detectedAt: 1_500, expiresAt: 3_000,
  }));
  assert.equal(otherStrategy.created, true);
  assert.equal(otherStrategy.record.correlationId, 'strategy-b:TEST');
  assert.equal((await lifecycle.get('tenant-b', first.record.alertId)), null);
});

test('orders active alerts deterministically by state urgency, expiry, detection time and id', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const lifecycle = new StrategyAlertLifecycle({ repository });
  await lifecycle.record('tenant-a', alert({ alertId: 'z-triggered', expiresAt: 2_000 }));
  await lifecycle.record('tenant-a', alert({ alertId: 'qualified-late', state: 'QUALIFIED', expiresAt: 2_500 }));
  await lifecycle.record('tenant-a', alert({ alertId: 'qualified-early', state: 'QUALIFIED', expiresAt: 1_500 }));
  await lifecycle.record('tenant-a', alert({ alertId: 'a-triggered', detectedAt: 900 }));

  const active = await lifecycle.listActive('tenant-a');
  assert.deepEqual(active.map((record) => record.alertId), [
    'qualified-early', 'qualified-late', 'a-triggered', 'z-triggered',
  ]);
  assert.ok(compareAlertPriority(active[0], active[1]) < 0);
});

test('enforces state transitions, terminal finality and idempotent reapplication', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const lifecycle = new StrategyAlertLifecycle({ repository });
  await lifecycle.record('tenant-a', alert());

  const qualified = await lifecycle.transition('tenant-a', alert().alertId, 'QUALIFIED', 'posterior qualified', { now: 1_100 });
  assert.equal(qualified.state, 'QUALIFIED');
  assert.equal(qualified.version, 2);
  assert.equal(qualified.transitions.length, 2);

  const idempotent = await lifecycle.transition('tenant-a', alert().alertId, 'QUALIFIED', 'posterior qualified', { now: 1_200 });
  assert.equal(idempotent.version, 2);
  assert.equal(idempotent.transitions.length, 2);

  await assert.rejects(() => lifecycle.transition('tenant-a', alert().alertId, 'TRIGGERED', 'regress'), /transition/i);
  await lifecycle.transition('tenant-a', alert().alertId, 'DISPATCHED', 'routed', { now: 1_300 });
  await lifecycle.transition('tenant-a', alert().alertId, 'RESOLVED', 'handled', { now: 1_400 });
  await assert.rejects(() => lifecycle.transition('tenant-a', alert().alertId, 'INVALIDATED', 'late'), /terminal|transition/i);
  await assert.rejects(() => lifecycle.transition('tenant-a', alert().alertId, 'RESOLVED', '   '), /reason/i);
  await assert.rejects(() => lifecycle.transition('tenant-a', 'unknown-alert', 'QUALIFIED', 'nope'), /not found/i);
});

test('expires due alerts without duplicating transitions or touching terminal records', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const lifecycle = new StrategyAlertLifecycle({ repository });
  await lifecycle.record('tenant-a', alert({ alertId: 'due', expiresAt: 2_000 }));
  await lifecycle.record('tenant-a', alert({ alertId: 'future', expiresAt: 5_000 }));
  await lifecycle.record('tenant-a', alert({ alertId: 'resolved', expiresAt: 1_500 }));
  await lifecycle.transition('tenant-a', 'resolved', 'RESOLVED', 'done', { now: 1_200 });

  const expired = await lifecycle.expire('tenant-a', 2_000);
  assert.deepEqual(expired.map((record) => record.alertId), ['due']);
  assert.equal(expired[0].state, 'EXPIRED');
  assert.deepEqual(await lifecycle.listActive('tenant-a'), [await lifecycle.get('tenant-a', 'future')]);
  const again = await lifecycle.expire('tenant-a', 2_000);
  assert.deepEqual(again, []);
  await assert.rejects(() => lifecycle.expire('tenant-a', Number.NaN), /timestamp/i);
});

test('recovers durable alert state and rejects stale optimistic writers', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const first = new StrategyAlertLifecycle({ repository });
  const recorded = await first.record('tenant-a', alert());
  const reloaded = new StrategyAlertLifecycle({ repository });
  const transitioned = await reloaded.transition('tenant-a', recorded.record.alertId, 'INVALIDATED', 'setup invalidated', { now: 1_500 });
  assert.equal(transitioned.version, 2);
  await assert.rejects(() => repository.save({ ...recorded.record, reason: 'stale' }, 1), StateConflictError);
  const stored = await reloaded.get('tenant-a', recorded.record.alertId);
  assert.equal(stored?.state, 'INVALIDATED');
});

test('postgres alert repository binds tenant-scoped idempotent inserts, CAS updates and filtered reads', async () => {
  const schema = await readFile(resolve(process.cwd(), 'database/schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS hpcc_strategy_alerts/i);
  assert.match(schema, /PRIMARY KEY\s*\(tenant_id, alert_id\)/i);
  assert.match(schema, /state IN \('TRIGGERED', 'QUALIFIED', 'DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED'\)/i);

  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const lifecycle = new StrategyAlertLifecycle({ repository: new InMemoryStrategyAlertRepository() });
  const base = (await lifecycle.record('tenant-a', alert())).record;
  const client = {
    async query(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      if (sql.includes('INSERT INTO hpcc_strategy_alerts')) {
        return { rows: calls.length === 1 ? [{ version: '1', payload: base }] : [] };
      }
      if (sql.includes('SELECT version, payload') && sql.includes('alert_id = $2')) {
        return { rows: [{ version: '1', payload: base }] };
      }
      if (sql.includes('UPDATE hpcc_strategy_alerts')) {
        return { rows: [{ version: '2', payload: { ...base, state: 'QUALIFIED', version: 2 } }] };
      }
      if (sql.includes('FROM hpcc_strategy_alerts')) {
        return { rows: [{ version: '1', payload: base }] };
      }
      return { rows: [] };
    },
  };
  const repository = new PostgresStrategyAlertRepository(client);
  const inserted = await repository.insert(base);
  assert.equal(inserted.created, true);
  assert.equal(inserted.record.version, 1);
  assert.match(calls[0].sql, /ON CONFLICT \(tenant_id, alert_id\) DO NOTHING/);
  assert.equal(calls[0].values[0], 'tenant-a');

  const stored = await repository.get('tenant-a', 'strategy-a:TEST:e-1');
  assert.equal(stored?.version, 1);
  assert.equal(calls[1].values[0], 'tenant-a');

  const saved = await repository.save({ ...base, state: 'QUALIFIED' }, 1);
  assert.equal(saved.version, 2);
  assert.match(calls[2].sql, /WHERE tenant_id = \$1 AND alert_id = \$2 AND version = \$3/);

  const listed = await repository.list('tenant-a', { states: ['TRIGGERED'], strategyId: 'strategy-a', instrument: 'TEST' });
  assert.equal(listed.length, 1);
  assert.match(calls[3].sql, /state = ANY/);
  assert.match(calls[3].sql, /strategy_id = \$2/);
  assert.match(calls[3].sql, /instrument = \$3/);

  const conflictClient = { async query() { return { rows: [] }; } };
  const conflict = new PostgresStrategyAlertRepository(conflictClient);
  await assert.rejects(() => conflict.save(base, 1), StateConflictError);
});

class MemoryJournal implements SurveillanceEventJournal {
  readonly events: SurveillanceEvent[] = [];
  async append(tenantId: string, event: SurveillanceEvent): Promise<boolean> {
    if (tenantId !== 'tenant-a') return false;
    if (this.events.some((entry) => entry.id === event.id)) return false;
    this.events.push(event);
    return true;
  }
  async replay(tenantId: string): Promise<readonly SurveillanceEvent[]> {
    return tenantId === 'tenant-a' ? this.events.slice() : [];
  }
  async replayPage(tenantId: string, cursor: ReplayCursor | undefined, limit: number): Promise<SurveillanceReplayPage> {
    const ordered = (tenantId === 'tenant-a' ? this.events.slice() : []).sort((left, right) =>
      left.occurredAt - right.occurredAt || left.id.localeCompare(right.id));
    const start = cursor === undefined ? 0 : ordered.findIndex((event) => event.occurredAt > cursor.occurredAt
      || event.occurredAt === cursor.occurredAt && event.id >= cursor.eventId) + (ordered.some((event) =>
      event.occurredAt === cursor.occurredAt && event.id === cursor.eventId) ? 1 : 0);
    const events = ordered.slice(start, start + limit);
    const last = events.at(-1);
    return { events, nextCursor: start + limit < ordered.length && last ? { occurredAt: last.occurredAt, eventId: last.id } : null };
  }
}

const triggerContract = (): DetectionContract => ({
  strategyId: 'strategy-a', version: '1.0.0', eventKinds: ['PRICE'], dependencies: ['close'],
  evaluate: (event) => event.payload.close === 12
    ? { state: 'TRIGGERED', reason: 'condition met', expiresAt: event.occurredAt + 1_000, evidence: { close: 12 } }
    : undefined,
});

const event = (id: string, occurredAt = 1_000): SurveillanceEvent => ({
  id, kind: 'PRICE', instrument: 'TEST', occurredAt, receivedAt: occurredAt, payload: { close: 12 },
});

test('canonical runtime persists surveillance alerts, authorizes lifecycle operations and dedupes replay recovery', async () => {
  const repository = new InMemoryStrategyAlertRepository();
  const journal = new MemoryJournal();
  const organization = {
    organizationId: 'org',
    positions: [{
      id: 'surveillance-agent', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
      capabilities: ['strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage'],
    }],
  };
  const runtime = createHpccRuntime({
    organization, tenantId: 'tenant-a', contextSources: [], countTokens: () => 0, runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillance: { contracts: [triggerContract()], maxEvents: 10 },
    surveillanceJournal: journal, strategyAlerts: repository,
  });

  const alerts = await runtime.ingestSurveillanceEvent('surveillance-agent', 'trading', event('e-1'));
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].executionAuthorized, false);

  const active = await runtime.listActiveAlerts('surveillance-agent', 'trading');
  assert.equal(active.length, 1);
  assert.equal(active[0].alertId, 'strategy-a:TEST:e-1');
  assert.equal(active[0].state, 'TRIGGERED');

  const qualified = await runtime.transitionAlert('surveillance-agent', 'trading', active[0].alertId, 'QUALIFIED', 'qualified locally', { now: 1_050 });
  assert.equal(qualified.state, 'QUALIFIED');
  assert.equal(qualified.executionAuthorized, false);

  const expired = await runtime.expireAlerts('surveillance-agent', 'trading', 3_000);
  assert.deepEqual(expired.map((record) => record.alertId), ['strategy-a:TEST:e-1']);

  const recovered = createHpccRuntime({
    organization, tenantId: 'tenant-a', contextSources: [], countTokens: () => 0, runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillance: { contracts: [triggerContract()], maxEvents: 10 },
    surveillanceJournal: journal, strategyAlerts: repository,
  });
  const replay = await recovered.recoverSurveillance('surveillance-agent', 'trading');
  assert.equal(replay.replayed, 1);
  assert.equal(replay.alerts, 1);
  const afterReplay = await repository.list('tenant-a');
  assert.equal(afterReplay.length, 1);
  assert.equal(afterReplay[0].state, 'EXPIRED');

  const denied = createHpccRuntime({
    organization: {
      organizationId: 'org',
      positions: [{ ...organization.positions[0], capabilities: ['strategy:evaluate'] }],
    },
    tenantId: 'tenant-a', contextSources: [], countTokens: () => 0, strategyAlerts: repository,
  });
  await assert.rejects(() => denied.listActiveAlerts('surveillance-agent', 'trading'), /capability|scope/i);
  await assert.rejects(
    () => denied.transitionAlert('surveillance-agent', 'trading', active[0].alertId, 'QUALIFIED', 'denied'),
    /capability|scope/i,
  );
});

test('runtime rejects alert lifecycle operations when no alert repository is configured', async () => {
  const runtime = createHpccRuntime({
    organization: {
      organizationId: 'org',
      positions: [{
        id: 'surveillance-agent', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
        capabilities: ['strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage'],
      }],
    },
    contextSources: [], countTokens: () => 0,
  });
  await assert.rejects(() => runtime.listActiveAlerts('surveillance-agent', 'trading'), /not configured/i);
});
