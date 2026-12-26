import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeCapability } from '../src/governance.ts';

const base = {
  positionId: 'trading/analyst',
  capability: 'market-data.read',
  jurisdiction: 'market-research',
  approval: 'not-required' as const,
  grants: [{
    positionId: 'trading/analyst',
    capability: 'market-data.read',
    jurisdictions: ['market-research'],
  }],
};

test('fails closed on an unrecognized runtime approval value', () => {
  const result = authorizeCapability({ ...base, approval: 'unknown' as never });
  assert.deepEqual(result, { allowed: false, reason: 'invalid-authorization-input' });
});

test('fails closed on an empty position identifier', () => {
  const result = authorizeCapability({ ...base, positionId: '  ' });
  assert.deepEqual(result, { allowed: false, reason: 'invalid-authorization-input' });
});
test('allows a capability only when the position grant and jurisdiction both match', () => {
  assert.deepEqual(authorizeCapability(base), { allowed: true, reason: 'grant-matched' });
});

test('denies side-effecting capabilities even outside the broker namespace', () => {
  const result = authorizeCapability({
    ...base,
    capability: 'robinhood.order.submit',
    grants: [{ positionId: 'trading/analyst', capability: 'robinhood.order.submit', jurisdictions: ['market-research'] }],
  });
  assert.deepEqual(result, { allowed: false, reason: 'side-effects-disabled' });
});
test('denies an unregistered mutating capability even when explicitly granted', () => {
  const result = authorizeCapability({
    ...base,
    capability: 'portfolio.rebalance',
    grants: [{ positionId: 'trading/analyst', capability: 'portfolio.rebalance', jurisdictions: ['market-research'] }],
  });
  assert.deepEqual(result, { allowed: false, reason: 'unregistered-capability' });
});

test('denies an unknown capability even when it does not match side-effect naming heuristics', () => {
  const result = authorizeCapability({
    ...base,
    capability: 'portfolio.adjust',
    grants: [{ positionId: 'trading/analyst', capability: 'portfolio.adjust', jurisdictions: ['market-research'] }],
  });
  assert.deepEqual(result, { allowed: false, reason: 'unregistered-capability' });
});

test('denies capabilities absent from the position grant set', () => {
  const result = authorizeCapability({ ...base, capability: 'market-data.history.read' });
  assert.deepEqual(result, { allowed: false, reason: 'no-matching-grant' });
});

test('denies a grant outside its declared jurisdiction', () => {
  const result = authorizeCapability({ ...base, jurisdiction: 'execution' });
  assert.deepEqual(result, { allowed: false, reason: 'jurisdiction-mismatch' });
});

test('fails closed when a required approval is not approved', () => {
  const result = authorizeCapability({ ...base, approval: 'required-pending' });
  assert.deepEqual(result, { allowed: false, reason: 'approval-pending' });
});

test('never grants live brokerage execution even when a grant is accidentally present', () => {
  const result = authorizeCapability({
    ...base,
    capability: 'broker.order.place',
    grants: [{
      positionId: 'trading/analyst',
      capability: 'broker.order.place',
      jurisdictions: ['market-research'],
    }],
  });
  assert.deepEqual(result, { allowed: false, reason: 'live-brokerage-disabled' });
});
