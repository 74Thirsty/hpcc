import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssetRegistry } from '../core/resources/assets.ts';
import type { AssetDefinition } from '../core/resources/assets.ts';

const equity: AssetDefinition = {
  id: 'asset:equity:AAPL', assetClass: 'equities', identifiers: { symbol: 'AAPL', mic: 'XNAS' },
  venues: ['XNAS'], brokerIds: ['broker:rh'], marketHours: ['US_REGULAR'],
  restrictions: [], minimumOrder: { quantity: 1 }, liquidity: { tier: 'high' },
  dataSources: ['market-data:primary'], compatibleStrategyIds: ['strategy:momentum'], version: 1,
};

test('indexes and returns assets by asset class and identifier', () => {
  const registry = createAssetRegistry([equity]);
  assert.equal(registry.get(equity.id)?.identifiers.symbol, 'AAPL');
  assert.deepEqual(registry.list({ assetClass: 'equities' }).map((asset) => asset.id), [equity.id]);
});

test('supports validated versioned asset updates without exposing mutable internals', () => {
  const registry = createAssetRegistry([equity]);
  registry.upsert({ ...equity, version: 2, restrictions: ['halted'] });
  assert.equal(registry.get(equity.id)?.version, 2);
  assert.equal(registry.get(equity.id)?.restrictions[0], 'halted');
  const returned = registry.get(equity.id)!;
  returned.restrictions.push('caller-mutation');
  assert.deepEqual(registry.get(equity.id)?.restrictions, ['halted']);
});

test('rejects duplicate ids, invalid classes, and stale version updates', () => {
  assert.throws(() => createAssetRegistry([equity, equity]), /duplicate asset id/i);
  assert.throws(() => createAssetRegistry([{ ...equity, assetClass: 'unknown' as never }]), /invalid asset/i);
  const registry = createAssetRegistry([equity]);
  assert.throws(() => registry.upsert({ ...equity, version: 1 }), /version must increase/i);
});
