import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OperationalApplication } from '../core/application/operational.ts';

test('operational application starts, checkpoints, and shuts down through the canonical lifecycle', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'hpcc-operational-'));
  const statePath = join(directory, 'state.json');
  const messages: string[] = [];
  try {
    const application = new OperationalApplication({ statePath, tickIntervalMs: 10, log: (message) => messages.push(message) });
    await application.start();
    assert.equal(application.getStatus().state, 'RUNNING');
    await new Promise((resolve) => setTimeout(resolve, 25));
    await application.stop('test shutdown');
    assert.equal(application.getStatus().state, 'STOPPED');
    const persisted = JSON.parse(readFileSync(statePath, 'utf8')) as { records: Array<{ namespace: string; id: string; version: number }> };
    const checkpoint = persisted.records.find((record) => record.namespace === 'hpcc' && record.id === 'operational');
    assert.ok(checkpoint);
    assert.ok(checkpoint.version >= 2);
    assert.ok(messages.some((message) => message.includes('running')));
    assert.ok(messages.some((message) => message.includes('stopped')));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('operational application exposes the same durable checkpoint version across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'hpcc-operational-restart-'));
  const statePath = join(directory, 'state.json');
  try {
    const first = new OperationalApplication({ statePath, log: () => undefined });
    await first.start();
    await first.stop('first shutdown');
    const second = new OperationalApplication({ statePath, log: () => undefined });
    await second.start();
    assert.equal(second.getStatus().state, 'RUNNING');
    await second.stop('second shutdown');
    const persisted = JSON.parse(readFileSync(statePath, 'utf8')) as { records: Array<{ namespace: string; id: string; version: number }> };
    assert.ok((persisted.records.find((record) => record.namespace === 'hpcc' && record.id === 'operational')?.version ?? 0) >= 4);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('operational application Command Center reads the running canonical runtime', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'hpcc-operational-web-'));
  const statePath = join(directory, 'state.json');
  let application: OperationalApplication | undefined;
  try {
    application = new OperationalApplication({ statePath, commandCenterToken: 'test-owner-token', commandCenterPort: 0, log: () => undefined });
    await application.start();
    const baseUrl = application.commandCenterUrl();
    assert.ok(baseUrl);
    const response = await fetch(`${baseUrl}/api/state`, { headers: { authorization: 'Bearer test-owner-token' } });
    assert.equal(response.status, 200);
    const body = await response.json() as { health: { organizationId: string }; execution: { workflowPersistence: string } };
    assert.equal(body.health.organizationId, 'stratagem');
    assert.equal(body.execution.workflowPersistence, 'DURABLE');
    await application.stop('test web shutdown');
  } finally {
    if (application && application.getStatus().state !== 'STOPPED') await application.stop('test web cleanup');
    rmSync(directory, { recursive: true, force: true });
  }
});
