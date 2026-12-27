import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresSurveillanceEventJournal } from '../core/trading/surveillance-journal.ts';
import type { SurveillanceEvent } from '../core/trading/surveillance.ts';

test('surveillance journal binds tenant-scoped idempotent append', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const event: SurveillanceEvent = { id: 'e-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: 10, receivedAt: 10, payload: { timeframe: '1d' } };
  const client = { async query(sql: string, values: readonly unknown[] = []) {
    calls.push({ sql, values });
    return { rows: [{ event_id: 'e-1' }] };
  } };
  const journal = new PostgresSurveillanceEventJournal(client);
  assert.equal(await journal.append('tenant-a', event), true);
  assert.match(calls[0].sql, /ON CONFLICT \(tenant_id, event_id\) DO NOTHING/);
  assert.deepEqual(calls[0].values.slice(0, 4), ['tenant-a', 'e-1', 'CANDLE', 'TEST']);
});

test('surveillance journal returns stable cursor pages without crossing tenant scope', async () => {
  const queries: Array<{ sql: string; values: readonly unknown[] }> = [];
  const row = (id: string, occurredAt: string) => ({ id, kind: 'CANDLE', instrument: 'TEST', occurredAt, receivedAt: occurredAt, sequence: null, payload: {} });
  const client = { async query(sql: string, values: readonly unknown[] = []) {
    queries.push({ sql, values });
    return { rows: queries.length === 1 ? [row('e-1', '10'), row('e-2', '10'), row('e-3', '10')] : [row('e-3', '10')] };
  } };
  const journal = new PostgresSurveillanceEventJournal(client);
  const first = await journal.replayPage('tenant-a', undefined, 2);
  assert.deepEqual(first.events.map((event) => event.id), ['e-1', 'e-2']);
  assert.deepEqual(first.nextCursor, { occurredAt: 10, eventId: 'e-2' });
  const second = await journal.replayPage('tenant-a', first.nextCursor, 2);
  assert.deepEqual(second.events.map((event) => event.id), ['e-3']);
  assert.equal(second.nextCursor, null);
  assert.match(queries[1].sql, /\(occurred_at_ms, event_id\) > \(\$2, \$3\)/);
  assert.deepEqual(queries[1].values, ['tenant-a', 10, 'e-2', 3]);
});

test('surveillance journal rejects invalid replay limits and malformed cursors', async () => {
  const journal = new PostgresSurveillanceEventJournal({ async query() { return { rows: [] }; } });
  await assert.rejects(() => journal.replayPage('tenant-a', undefined, 0), /limit/i);
  await assert.rejects(() => journal.replayPage('tenant-a', { occurredAt: NaN, eventId: 'e' }, 2), /cursor/i);
});
