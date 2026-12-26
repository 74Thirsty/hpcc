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
