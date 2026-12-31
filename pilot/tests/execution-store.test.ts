import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendExecutionEvent, inspectExecutionJournal, readExecutionEvents } from '../src/execution-store.ts';

const event = {
  executionId: 'exec-test-1',
  sequence: 1,
  state: 'authorized' as const,
  positionId: 'trading/analyst',
  capability: 'market-data.read',
  authorization: 'allow' as const,
  contextSourceIds: ['org:rules', 'task:signal'],
};

test('persists execution events as append-only JSONL and reads them back', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  try {
    await appendExecutionEvent(path, event);
    await appendExecutionEvent(path, { ...event, sequence: 2, state: 'completed' });
    const records = await readExecutionEvents(path);
    assert.deepEqual(records, [event, { ...event, sequence: 2, state: 'completed' }]);
    const raw = await readFile(path, 'utf8');
    assert.equal(raw.trimEnd().split('\n').length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('rejects completed as the first event and rejects transitions after denial', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  try {
    await assert.rejects(appendExecutionEvent(path, { ...event, state: 'completed' }), /invalid initial state/);
    await appendExecutionEvent(path, { ...event, state: 'denied', authorization: 'deny' });
    await assert.rejects(
      appendExecutionEvent(path, { ...event, sequence: 2, state: 'authorized' }),
      /terminal execution state/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('rejects identity changes and malformed records while replaying journal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  try {
    await appendExecutionEvent(path, event);
    await assert.rejects(
      appendExecutionEvent(path, { ...event, sequence: 2, state: 'completed', capability: 'broker.order.place' }),
      /execution identity changed/,
    );
    await readFile(path, 'utf8');
    await appendFile(path, JSON.stringify({ executionId: 'broken' }) + '\n');
    await assert.rejects(readExecutionEvents(path), /invalid execution event at line 2/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('refuses to append after an unterminated journal record without changing it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  const raw = JSON.stringify(event);
  try {
    await appendFile(path, raw);
    await assert.rejects(
      appendExecutionEvent(path, { ...event, sequence: 2, state: 'completed' }),
      /journal is not replay-safe/,
    );
    assert.equal(await readFile(path, 'utf8'), raw);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('serializes concurrent appends in one process so terminal events cannot race', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  try {
    await appendExecutionEvent(path, event);
    const results = await Promise.allSettled([
      appendExecutionEvent(path, { ...event, sequence: 2, state: 'completed' }),
      appendExecutionEvent(path, { ...event, sequence: 2, state: 'failed' }),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    const records = await readExecutionEvents(path);
    assert.equal(records.length, 2);
    assert.equal(records[1].sequence, 2);
    assert.ok(['completed', 'failed'].includes(records[1].state));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('inspects a clean journal as replay-safe without changing it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  const raw = `${JSON.stringify(event)}\n`;
  try {
    await appendFile(path, raw);
    const report = await inspectExecutionJournal(path);
    assert.deepEqual(report, {
      replaySafe: true,
      validRecordCount: 1,
      lastValidByteOffset: new TextEncoder().encode(raw).length,
      tail: 'none',
      issueLine: null,
    });
    assert.equal(await readFile(path, 'utf8'), raw);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('reports an unterminated tail and preserves the valid prefix offset', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  const prefix = `${JSON.stringify(event)}\n`;
  const raw = `${prefix}{"executionId":"torn`;
  try {
    await appendFile(path, raw);
    const report = await inspectExecutionJournal(path);
    assert.deepEqual(report, {
      replaySafe: false,
      validRecordCount: 1,
      lastValidByteOffset: new TextEncoder().encode(prefix).length,
      tail: 'unterminated',
      issueLine: 2,
    });
    assert.equal(await readFile(path, 'utf8'), raw);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('marks malformed interior records unsafe and does not skip them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  const prefix = `${JSON.stringify(event)}\n`;
  const raw = `${prefix}{bad json}\n${JSON.stringify({ ...event, executionId: 'exec-test-2' })}\n`;
  try {
    await appendFile(path, raw);
    const report = await inspectExecutionJournal(path);
    assert.deepEqual(report, {
      replaySafe: false,
      validRecordCount: 1,
      lastValidByteOffset: new TextEncoder().encode(prefix).length,
      tail: 'malformed',
      issueLine: 2,
    });
    assert.equal(await readFile(path, 'utf8'), raw);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('treats a missing journal as an empty replay-safe journal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hpcc-pilot-'));
  const path = join(dir, 'events.jsonl');
  try {
    assert.deepEqual(await inspectExecutionJournal(path), {
      replaySafe: true, validRecordCount: 0, lastValidByteOffset: 0, tail: 'none', issueLine: null,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

