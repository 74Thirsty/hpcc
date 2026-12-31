import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileContext } from '../src/context-compiler.ts';
import { authorizeCapability } from '../src/governance.ts';
import { appendExecutionEvent, readExecutionEvents } from '../src/execution-store.ts';

test('end-to-end pilot path compiles inherited rules, gates a read, and records evidence', async () => {
  const context = compileContext({
    hierarchy: [{ id: 'org:risk', layer: 1, mandatory: true, text: 'Preserve capital; no live orders in pilot.' }],
    assignment: [{ id: 'task:scan', layer: 4, mandatory: false, text: 'Inspect a supplied paper-trading signal.' }],
    maxChars: 500,
  });
  const decision = authorizeCapability({
    positionId: 'trading/analyst',
    capability: 'market-data.read',
    jurisdiction: 'market-research',
    approval: 'not-required',
    grants: [{
      positionId: 'trading/analyst',
      capability: 'market-data.read',
      jurisdictions: ['market-research'],
    }],
  });
  assert.equal(decision.allowed, true);

  const dir = await mkdtemp(join(tmpdir(), 'hpcc-e2e-'));
  const path = join(dir, 'events.jsonl');
  try {
    await appendExecutionEvent(path, {
      executionId: 'pilot-e2e-1', sequence: 1, state: 'authorized',
      positionId: 'trading/analyst', capability: 'market-data.read', authorization: 'allow',
      contextSourceIds: context.included.map((item) => item.id),
    });
    await appendExecutionEvent(path, {
      executionId: 'pilot-e2e-1', sequence: 2, state: 'completed',
      positionId: 'trading/analyst', capability: 'market-data.read', authorization: 'allow',
      contextSourceIds: context.included.map((item) => item.id),
    });
    const events = await readExecutionEvents(path);
    assert.deepEqual(events.map((event) => event.state), ['authorized', 'completed']);
    assert.ok(events.every((event) => event.contextSourceIds.includes('org:risk')));
    assert.ok(context.totalChars > 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
