import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrokerIndex } from '../core/resources/brokers.ts';
import type { BrokerDefinition } from '../core/resources/brokers.ts';

const broker: BrokerDefinition = {
  id: 'broker:rh', name: 'Example broker', status: 'VERIFIED_TEST',
  assetClasses: ['equities', 'options'], orderTypes: ['market', 'limit'], capabilities: ['read-account', 'submit-order'],
  accountTypes: ['individual'], apiAvailable: true, mcpServerIds: [], fees: { equityPerOrder: 0 },
  spreadConsiderations: ['market-dependent'], fractionalTrading: true, minimumOrders: { equity: 1 },
  tradingHours: ['US_REGULAR'], settlement: ['T+1'], restrictions: [], authentication: { mode: 'external-secret-reference' }, version: 1,
};

test('indexes brokers by supported asset class and exposes their capability facts', () => {
  const index = createBrokerIndex([broker]);
  assert.deepEqual(index.list({ assetClass: 'options' }).map((item) => item.id), [broker.id]);
  assert.equal(index.get(broker.id)?.capabilities.includes('submit-order'), true);
});

test('distinguishes unverified connectivity from verified test connectivity', () => {
  const index = createBrokerIndex([{ ...broker, status: 'UNVERIFIED' }]);
  assert.equal(index.list({ executableOnly: true }).length, 0);
  assert.equal(index.list({ executableOnly: false }).length, 1);
});

test('rejects duplicate brokers, malformed capabilities, and stale versions', () => {
  assert.throws(() => createBrokerIndex([broker, broker]), /duplicate broker id/i);
  assert.throws(() => createBrokerIndex([{ ...broker, capabilities: [''] }]), /invalid broker/i);
  const index = createBrokerIndex([broker]);
  assert.throws(() => index.upsert({ ...broker, version: 1 }), /version must increase/i);
});
