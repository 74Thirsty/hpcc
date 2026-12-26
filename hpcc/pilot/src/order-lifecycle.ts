export type OrderState =
  | 'authorized' | 'submitted' | 'accepted' | 'pending' | 'partially_filled'
  | 'filled' | 'rejected' | 'cancel_pending' | 'canceled' | 'expired' | 'unknown';
export type OrderEvent = {
  executionId: string;
  idempotencyKey: string;
  requestHash: string;
  requestedQuantity: number;
  filledQuantity: number;
  observedAtMs: number;
  state: OrderState;
  source: 'local' | 'broker';
  brokerOrderId?: string;
};
export type TransitionDecision = { allowed: true; reason: 'valid-transition' } | { allowed: false; reason: string };

const allowedNext: Record<OrderState, OrderState[]> = {
  authorized: ['submitted', 'rejected', 'unknown'],
  submitted: ['accepted', 'pending', 'partially_filled', 'filled', 'rejected', 'unknown'],
  accepted: ['pending', 'partially_filled', 'filled', 'rejected', 'cancel_pending', 'expired', 'unknown'],
  pending: ['pending', 'partially_filled', 'filled', 'rejected', 'cancel_pending', 'expired', 'unknown'],
  partially_filled: ['partially_filled', 'filled', 'rejected', 'cancel_pending', 'expired', 'unknown'],
  cancel_pending: ['pending', 'partially_filled', 'filled', 'rejected', 'canceled', 'expired', 'unknown'],
  unknown: ['accepted', 'pending', 'partially_filled', 'filled', 'rejected', 'canceled', 'expired'],
  filled: [],
  rejected: [],
  canceled: [],
  expired: [],
};
const localStates = new Set<OrderState>(['authorized', 'submitted', 'cancel_pending']);
const brokerStates = new Set<OrderState>(['accepted', 'pending', 'partially_filled', 'filled', 'rejected', 'canceled', 'expired']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const validEvent = (event: OrderEvent) =>
  Boolean(event && nonEmpty(event.executionId) && nonEmpty(event.idempotencyKey) && nonEmpty(event.requestHash) &&
    Number.isFinite(event.requestedQuantity) && event.requestedQuantity > 0 &&
    Number.isFinite(event.filledQuantity) && event.filledQuantity >= 0 && event.filledQuantity <= event.requestedQuantity &&
    Number.isFinite(event.observedAtMs) && event.observedAtMs >= 0 &&
    Object.hasOwn(allowedNext, event.state) && ['local', 'broker'].includes(event.source));

export function validateOrderTransition(previous: OrderEvent | null, next: OrderEvent): TransitionDecision {
  if (!validEvent(next)) return { allowed: false, reason: 'invalid-order-event' };
  if ((localStates.has(next.state) && next.source !== 'local') ||
      (brokerStates.has(next.state) && next.source !== 'broker')) {
    return { allowed: false, reason: 'invalid-state-source' };
  }
  if (next.state === 'partially_filled' && (next.filledQuantity <= 0 || next.filledQuantity >= next.requestedQuantity)) {
    return { allowed: false, reason: 'invalid-partial-fill-quantity' };
  }
  if (next.state === 'filled' && next.filledQuantity !== next.requestedQuantity) {
    return { allowed: false, reason: 'filled-quantity-mismatch' };
  }
  if (previous === null) {
    return next.state === 'authorized' && next.source === 'local' && next.filledQuantity === 0
      ? { allowed: true, reason: 'valid-transition' }
      : { allowed: false, reason: 'invalid-initial-state' };
  }
  if (!validEvent(previous)) return { allowed: false, reason: 'invalid-prior-event' };
  if (!allowedNext[previous.state].includes(next.state)) return { allowed: false, reason: 'invalid-state-transition' };
  if (previous.executionId !== next.executionId || previous.idempotencyKey !== next.idempotencyKey || previous.requestHash !== next.requestHash) {
    return { allowed: false, reason: 'order-correlation-mismatch' };
  }
  if (previous.requestedQuantity !== next.requestedQuantity) return { allowed: false, reason: 'requested-quantity-changed' };
  if (next.filledQuantity < previous.filledQuantity) return { allowed: false, reason: 'filled-quantity-regressed' };
  if (next.observedAtMs < previous.observedAtMs) return { allowed: false, reason: 'observation-time-regressed' };
  if (previous.brokerOrderId && previous.brokerOrderId !== next.brokerOrderId) {
    return { allowed: false, reason: 'broker-order-id-changed' };
  }
  return { allowed: true, reason: 'valid-transition' };
}

export function assertUniqueSubmission(idempotencyKey: string, requestHash: string, knownOrders: readonly OrderEvent[]): TransitionDecision {
  if (!nonEmpty(idempotencyKey) || !nonEmpty(requestHash)) return { allowed: false, reason: 'idempotency-and-request-hash-required' };
  if (!Array.isArray(knownOrders) || knownOrders.some((event) => !validEvent(event))) {
    return { allowed: false, reason: 'invalid-order-history' };
  }
  if (knownOrders.some((event) => event.idempotencyKey === idempotencyKey)) {
    return { allowed: false, reason: 'duplicate-idempotency-key' };
  }
  const latest = new Map<string, OrderEvent>();
  for (const event of knownOrders) {
    const previous = latest.get(event.executionId);
    if (!previous || event.observedAtMs >= previous.observedAtMs) latest.set(event.executionId, event);
  }
  const unresolved = new Set<OrderState>([
    'authorized', 'submitted', 'accepted', 'pending', 'partially_filled', 'cancel_pending', 'unknown',
  ]);
  if ([...latest.values()].some((event) => event.requestHash === requestHash && unresolved.has(event.state))) {
    return { allowed: false, reason: 'duplicate-unresolved-request' };
  }
  return { allowed: true, reason: 'valid-transition' };
}
