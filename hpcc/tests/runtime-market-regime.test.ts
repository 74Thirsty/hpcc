import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';

const org = { organizationId: 'org', positions: [{ id: 'market-agent', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'], capabilities: ['strategy:evaluate'] }] };
const bars = Array.from({ length: 55 }, (_, index) => { const close = 100 + index; return { timestamp: new Date(Date.now() - (55 - index) * 60_000).toISOString(), open: close - 0.2, high: close + 0.5, low: close - 0.5, close, volume: 100 }; });

test('canonical runtime classifies market regimes only inside the position jurisdiction', () => {
  const runtime = createHpccRuntime({ organization: org, contextSources: [], countTokens: () => 0 });
  assert.equal(runtime.classifyMarketRegime('market-agent', 'trading', bars).regime, 'TRENDING_UP');
  assert.throws(() => runtime.classifyMarketRegime('market-agent', 'outside', bars), /jurisdiction/i);
});
