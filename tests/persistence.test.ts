import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresStateStore, StateConflictError } from '../core/persistence/state-store.ts';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { SqlClient } from '../core/persistence/state-store.ts';

test('defines tenant-isolated durable JSON state with a composite primary key', async () => {
  const schema = await readFile(resolve(process.cwd(), 'database/schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS hpcc_state/i);
  assert.match(schema, /payload\s+jsonb\s+NOT NULL/i);
  assert.match(schema, /PRIMARY KEY\s*\(tenant_id, namespace, record_id\)/i);
  assert.match(schema, /version\s+bigint\s+NOT NULL/i);
});


test('inserts a tenant-scoped versioned state record with bound parameters', async () => {
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  const client: SqlClient = {
    async query(text, values = []) {
      calls.push({ text, values });
      return { rows: [{ tenantId: 'tenant-a', namespace: 'strategy', id: 's052', version: 1, payload: { enabled: false } }] };
    },
  };
  const store = new PostgresStateStore(client);
  const saved = await store.save({ tenantId: 'tenant-a', namespace: 'strategy', id: 's052', payload: { enabled: false } }, null);
  assert.equal(saved.version, 1);
  assert.match(calls[0].text, /ON CONFLICT/);
  assert.deepEqual(calls[0].values, ['tenant-a', 'strategy', 's052', JSON.stringify({ enabled: false }), null]);
});

test('uses compare-and-swap and reports stale writers instead of overwriting', async () => {
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  const client: SqlClient = {
    async query(text, values = []) { calls.push({ text, values }); return { rows: [] }; },
  };
  const store = new PostgresStateStore(client);
  await assert.rejects(
    store.save({ tenantId: 'tenant-a', namespace: 'agent', id: 'risk', payload: { state: 'ready' } }, 3),
    StateConflictError,
  );
  assert.match(calls[0].text, /WHERE \$5::bigint IS NULL/);
  assert.match(calls[0].text, /WHERE hpcc_state\.version = \$5/);
});

test('defines an account-scoped unique execution reservation for durable duplicate protection', async () => {
  const schema = await readFile(resolve(process.cwd(), 'database/schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS hpcc_execution_reservations/i);
  assert.match(schema, /PRIMARY KEY\s*\(tenant_id, account_id, idempotency_key\)/i);
});

test('atomically reserves an account-scoped idempotency key and returns false on duplicate', async () => {
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  let inserted = false;
  const client: SqlClient = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (inserted) return { rows: [] };
      inserted = true;
      return { rows: [{ accountId: 'acct-1', idempotencyKey: 'idem-1' }] };
    },
  };
  const store = new PostgresStateStore(client);
  const reservation = { tenantId: 'tenant-1', accountId: 'acct-1', idempotencyKey: 'idem-1', assignmentId: 'task-1' };
  assert.equal(await store.reserveExecution(reservation), true);
  assert.equal(await store.reserveExecution(reservation), false);
  assert.match(calls[0].text, /ON CONFLICT\s*\(tenant_id, account_id, idempotency_key\)\s+DO NOTHING/i);
  assert.deepEqual(calls[0].values, ['tenant-1', 'acct-1', 'idem-1', 'task-1']);
});

test('atomically advances an execution reservation only from the expected status', async () => {
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  let advanced = false;
  const client: SqlClient = {
    async query(text, values = []) {
      calls.push({ text, values });
      if (advanced) return { rows: [] };
      advanced = true;
      return { rows: [{ status: 'FILLED' }] };
    },
  };
  const store = new PostgresStateStore(client);
  const transition = { tenantId: 'tenant-1', accountId: 'acct-1', idempotencyKey: 'idem-1', from: 'RESERVED' as const, to: 'FILLED' as const };
  assert.equal(await store.transitionExecutionReservation(transition), true);
  assert.equal(await store.transitionExecutionReservation(transition), false);
  assert.match(calls[0].text, /WHERE tenant_id = \$1 AND account_id = \$2 AND idempotency_key = \$3 AND status = \$4/i);
  assert.deepEqual(calls[0].values, ['tenant-1', 'acct-1', 'idem-1', 'RESERVED', 'FILLED']);
});

test('reads a single tenant namespace and identifier using bound parameters', async () => {
  let parameters: readonly unknown[] = [];
  const client: SqlClient = {
    async query(_text, values = []) {
      parameters = values;
      return { rows: [{ tenantId: 'tenant-a', namespace: 'operational', id: 'job-7', version: 2, payload: { status: 'running' } }] };
    },
  };
  const store = new PostgresStateStore(client);
  const record = await store.get('tenant-a', 'operational', 'job-7');
  assert.deepEqual(parameters, ['tenant-a', 'operational', 'job-7']);
  assert.equal(record?.version, 2);
  assert.deepEqual(record?.payload, { status: 'running' });
});
