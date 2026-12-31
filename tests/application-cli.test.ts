import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cli = resolve('core/application/cli.ts');
const config = {
  tenantId: 'stratagem',
  organization: { organizationId: 'stratagem', positions: [
    { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
  ] },
  contextSources: [
    { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Owner restrictions apply.', positionIds: [], jurisdictions: [] },
  ],
};

function runCli(contents: unknown) {
  const dir = mkdtempSync(join(tmpdir(), 'hpcc-cli-'));
  const file = join(dir, 'runtime.json');
  writeFileSync(file, JSON.stringify(contents));
  try {
    return spawnSync(process.execPath, ['--experimental-strip-types', cli, '--check', '--config', file], { encoding: 'utf8' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function diagnostics(result: ReturnType<typeof spawnSync>) {
  return JSON.stringify({ status: result.status, signal: result.signal, error: result.error?.message, stdout: result.stdout, stderr: result.stderr });
}

test('CLI initializes the canonical runtime from a valid local configuration', () => {
  const result = runCli(config);
  assert.equal(result.status, 0, diagnostics(result));
  assert.match(result.stdout, /"status":"DEGRADED"/, diagnostics(result));
  assert.match(result.stdout, /"tradingReady":false/);
  assert.doesNotMatch(result.stdout, /Owner restrictions apply/);
});

test('CLI fails closed and reports invalid configuration without exposing config values', () => {
  const invalid = { ...config, tenantId: '' };
  const result = runCli(invalid);
  assert.equal(result.status, 1, diagnostics(result));
  assert.match(result.stderr, /tenant id is required/i, diagnostics(result));
  assert.doesNotMatch(result.stderr, /Owner restrictions apply/);
});
