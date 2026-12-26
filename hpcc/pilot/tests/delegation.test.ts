import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeDelegation } from '../src/delegation.ts';

const delegation = {
  fromPosition: 'trading/strategist',
  toPosition: 'trading/market-analyst',
  requestedCapability: 'market-data.read',
  requestedJurisdiction: 'market-research',
  sourceCapabilities: ['market-data.read'],
  recipientCapabilities: ['market-data.read'],
  sourceJurisdictions: ['market-research', 'execution'],
  recipientJurisdictions: ['market-research'],
  approval: 'not-required' as const,
};

test('fails closed on invalid delegation input or approval state', () => {
  const result = authorizeDelegation({ ...delegation, approval: 'unknown' as never });
  assert.deepEqual(result, { allowed: false, reason: 'invalid-delegation-input' });
});
test('allows delegation only within the recipient position grant and jurisdiction', () => {
  assert.deepEqual(authorizeDelegation(delegation), { allowed: true, reason: 'delegation-within-authority' });
});

test('never delegates side-effecting capabilities in the pilot', () => {
  const result = authorizeDelegation({
    ...delegation,
    requestedCapability: 'robinhood.order.submit',
    sourceCapabilities: ['robinhood.order.submit'],
    recipientCapabilities: ['robinhood.order.submit'],
  });
  assert.deepEqual(result, { allowed: false, reason: 'side-effects-disabled' });
});
test('denies delegation of unregistered capabilities even when both positions list them', () => {
  const result = authorizeDelegation({
    ...delegation,
    requestedCapability: 'portfolio.rebalance',
    sourceCapabilities: ['portfolio.rebalance'],
    recipientCapabilities: ['portfolio.rebalance'],
  });
  assert.deepEqual(result, { allowed: false, reason: 'unregistered-capability' });
});

test('prevents delegation from expanding the source position authority', () => {
  const result = authorizeDelegation({ ...delegation, requestedJurisdiction: 'execution' });
  assert.deepEqual(result, { allowed: false, reason: 'recipient-jurisdiction-denied' });
});

test('fails closed when delegation approval is pending', () => {
  const result = authorizeDelegation({ ...delegation, approval: 'required-pending' });
  assert.deepEqual(result, { allowed: false, reason: 'approval-pending' });
});
