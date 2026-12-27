import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PostgresStateStore } from '../core/persistence/state-store.ts';
import { createPostgresSqlClient } from '../core/persistence/postgres-client.ts';
import { PostgresStrategyOutcomeRepository, StrategyPerformanceService } from '../core/trading/strategy-performance.ts';
import { PostgresSurveillanceEventJournal } from '../core/trading/surveillance-journal.ts';

const connectionString = process.env.HPCC_TEST_DATABASE_URL;
test('isolated PostgreSQL enforces atomic reservations, account isolation, CAS transitions, and restart recovery', async (context) => {
  if (!connectionString) { context.skip('HPCC_TEST_DATABASE_URL is not set'); return; }
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  const client = createPostgresSqlClient(connectionString);
  try {
    await client.query(schema);
    await client.query('DELETE FROM hpcc_execution_reservations WHERE tenant_id = $1', ['integration-tenant']);
    await client.query('DELETE FROM hpcc_state WHERE tenant_id = $1', ['integration-tenant']);
    await client.query('DELETE FROM hpcc_strategy_outcomes WHERE tenant_id = $1', ['integration-tenant']);
    await client.query('DELETE FROM hpcc_surveillance_events WHERE tenant_id = $1', ['integration-tenant']);
    const performance = new StrategyPerformanceService(new PostgresStrategyOutcomeRepository(client));
    assert.equal((await performance.record({ tenantId: 'integration-tenant', accountId: 'account-a', outcomeId: 'outcome-a', strategyId: 'strategy-a', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true })).recorded, true);
    assert.equal((await performance.record({ tenantId: 'integration-tenant', accountId: 'account-a', outcomeId: 'outcome-a', strategyId: 'strategy-a', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true })).recorded, false);
    assert.equal((await performance.posterior({ tenantId: 'integration-tenant', accountId: 'account-a', strategyId: 'strategy-a', marketRegime: 'trend' })).ok, true);
    const wrongAccount = await performance.posterior({ tenantId: 'integration-tenant', accountId: 'account-b', strategyId: 'strategy-a', marketRegime: 'trend' });
    assert.equal(wrongAccount.ok && wrongAccount.observations.n, 0);
    const journal = new PostgresSurveillanceEventJournal(client);
    const marketEvent = { id: 'event-1', kind: 'CANDLE' as const, instrument: 'TEST', occurredAt: 100, receivedAt: 101, payload: { value: 2 } };
    const marketEvent2 = { ...marketEvent, id: 'event-2', payload: { value: 3 } };
    assert.equal(await journal.append('integration-tenant', marketEvent), true);
    assert.equal(await journal.append('integration-tenant', marketEvent), false);
    assert.equal(await journal.append('integration-tenant', marketEvent2), true);
    const page1 = await journal.replayPage('integration-tenant', undefined, 1);
    assert.deepEqual(page1.events, [marketEvent]);
    assert.deepEqual(page1.nextCursor, { occurredAt: 100, eventId: 'event-1' });
    const page2 = await journal.replayPage('integration-tenant', page1.nextCursor!, 1);
    assert.deepEqual(page2.events, [marketEvent2]);
    assert.equal(page2.nextCursor, null);
    assert.deepEqual(await journal.replay('integration-tenant'), [marketEvent, marketEvent2]);
    assert.deepEqual(await journal.replay('other-tenant'), []);
    const store = new PostgresStateStore(client);
    const reservation = { tenantId: 'integration-tenant', accountId: 'account-a', idempotencyKey: 'same-command', assignmentId: 'assignment-a' };
    const raced = await Promise.all(Array.from({ length: 24 }, () => store.reserveExecution(reservation)));
    assert.equal(raced.filter(Boolean).length, 1);
    assert.equal(await store.reserveExecution({ ...reservation, accountId: 'account-b' }), true);
    assert.equal(await store.transitionExecutionReservation({ tenantId: reservation.tenantId, accountId: reservation.accountId, idempotencyKey: reservation.idempotencyKey, from: 'RESERVED', to: 'SUBMITTED' }), true);
    assert.equal(await store.transitionExecutionReservation({ tenantId: reservation.tenantId, accountId: reservation.accountId, idempotencyKey: reservation.idempotencyKey, from: 'RESERVED', to: 'FILLED' }), false);
    const saved = await store.save({ tenantId: reservation.tenantId, namespace: 'recovery-test', id: 'one', payload: { checkpoint: 1 } }, null);
    await client.close();
    const restartedClient = createPostgresSqlClient(connectionString);
    try {
      const restartedStore = new PostgresStateStore(restartedClient);
      assert.equal(await restartedStore.reserveExecution(reservation), false);
      assert.equal((await restartedStore.get<{ checkpoint: number }>(reservation.tenantId, saved.namespace, saved.id))?.payload.checkpoint, 1);
      await assert.rejects(() => restartedStore.save({ tenantId: reservation.tenantId, namespace: saved.namespace, id: saved.id, payload: { checkpoint: 2 } }, null), /version conflict/i);
      assert.equal(await restartedStore.transitionExecutionReservation({ tenantId: reservation.tenantId, accountId: reservation.accountId, idempotencyKey: reservation.idempotencyKey, from: 'SUBMITTED', to: 'FILLED' }), true);
    } finally { await restartedClient.close(); }
  } finally { await client.close(); }
});
