import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runtimeSource = readFileSync(new URL('../core/application/runtime.ts', import.meta.url), 'utf8');
const servicesSource = readFileSync(new URL('../core/application/domain-services.ts', import.meta.url), 'utf8');

test('canonical runtime consumes ASSE services through one composition boundary', () => {
  assert.doesNotMatch(runtimeSource, /from ['"]\.\.\/trading\//);
  assert.match(runtimeSource, /from ['"]\.\/domain-services\.ts['"]/);
  assert.match(servicesSource, /trading\/surveillance\.ts/);
  assert.match(servicesSource, /trading\/order-lifecycle\.ts/);
});
