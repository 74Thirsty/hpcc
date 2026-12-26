import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrderTransition, assertUniqueSubmission } from '../src/order-lifecycle.ts';

const event = {
  executionId: 'exec-1',
  idempotencyKey: 'idem-1',
  requestHash: 'sha256:request-fingerprint',
  requestedQuantity: 2,
  filledQuantity: 0,
  observedAtMs: 10_000,
  state: 'authorized' as const,
  source: 'local' as const,
};

test('tracks submit, broker acceptance, partial fill, and final fill as distinct states', () => {
  const submitted = { ...event, observedAtMs: 10_100, state: 'submitted' as const };
  const accepted = { ...submitted, observedAtMs: 10_200, state: 'accepted' as const, source: 'broker' as const, brokerOrderId: 'rh-1' };
  const partial = { ...accepted, observedAtMs: 10_300, state: 'partially_filled' as const, filledQuantity: 1 };
  const filled = { ...partial, observedAtMs: 10_400, state: 'filled' as const, filledQuantity: 2 };
  assert.equal(validateOrderTransition(null, event).allowed, true);
  assert.equal(validateOrderTransition(event, submitted).allowed, true);
  assert.equal(validateOrderTransition(submitted, accepted).allowed, true);
  assert.equal(validateOrderTransition(accepted, partial).allowed, true);
  assert.equal(validateOrderTransition(partial, filled).allowed, true);
});

test('does not equate cancel request with broker-confirmed cancellation', () => {
  const pending = { ...event, state: 'pending' as const, source: 'broker' as const, brokerOrderId: 'rh-1' };
  const cancel = { ...pending, observedAtMs: 10_100, state: 'cancel_pending' as const, source: 'local' as const };
  const confirmed = { ...cancel, observedAtMs: 10_200, state: 'canceled' as const, source: 'broker' as const };
  assert.equal(validateOrderTransition(pending, cancel).allowed, true);
  assert.equal(validateOrderTransition(cancel, confirmed).allowed, true);
  assert.equal(validateOrderTransition(cancel, { ...cancel, state: 'canceled' as const }).allowed, false);
});

test('rejects quantity regression, overfill, identity changes, and backward timestamps', () => {
  const partial = { ...event, state: 'partially_filled' as const, source: 'broker' as const, brokerOrderId: 'rh-1', filledQuantity: 1 };
  assert.equal(validateOrderTransition(partial, { ...partial, filledQuantity: 0, observedAtMs: 10_100 }).allowed, false);
  assert.equal(validateOrderTransition(partial, { ...partial, filledQuantity: 3, state: 'filled' as const, observedAtMs: 10_100 }).allowed, false);
  assert.equal(validateOrderTransition(partial, { ...partial, idempotencyKey: 'other', observedAtMs: 10_100 }).allowed, false);
  assert.equal(validateOrderTransition(partial, { ...partial, observedAtMs: 9_000 }).allowed, false);
});

test('blocks a second request hash while a matching order is unresolved even with a new idempotency key', () => {
  const unresolved = { ...event, state: 'unknown' as const, source: 'local' as const };
  assert.deepEqual(assertUniqueSubmission('idem-2', unresolved.requestHash, [unresolved]), {
    allowed: false,
    reason: 'duplicate-unresolved-request',
  });
});
test('does not resubmit an idempotency key already associated with an execution', () => {
  assert.equal(assertUniqueSubmission(event.idempotencyKey, event.requestHash, []).allowed, true);
  assert.deepEqual(assertUniqueSubmission(event.idempotencyKey, event.requestHash, [event]), { allowed: false, reason: 'duplicate-idempotency-key' });
});
