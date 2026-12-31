import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresSqlClient } from '../core/persistence/postgres-client.ts';

test('PostgreSQL adapter returns rows from a parameterized query and can close its pool', async (context) => {
  const connectionString = process.env.HPCC_TEST_DATABASE_URL;
  if (!connectionString) { context.skip('HPCC_TEST_DATABASE_URL is not set; real PostgreSQL integration is opt-in'); return; }
  const client = createPostgresSqlClient(connectionString);
  try {
    const result = await client.query('SELECT $1::text AS value', ['integration']);
    assert.deepEqual(result.rows, [{ value: 'integration' }]);
  } finally {
    await client.close();
  }
});
