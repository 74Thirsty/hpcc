import assert from 'node:assert/strict';
import test from 'node:test';
import { SurveillanceEngine, type DetectionContract } from '../core/trading/surveillance.ts';

const event = (id: string, kind: 'PRICE' | 'CANDLE' = 'PRICE', occurredAt = 100) => ({
  id, kind, instrument: 'TEST', occurredAt, receivedAt: occurredAt, payload: { close: 12 },
});

function contract(strategyId = 'strategy-a'): DetectionContract {
  return {
    strategyId, version: '1.0.0', eventKinds: ['PRICE'], dependencies: ['close'], maximumLatencyMs: 1000,
    evaluate: (input) => input.payload.close === 12
      ? { state: 'TRIGGERED', reason: 'condition met', expiresAt: 200, evidence: { close: 12 } }
      : undefined,
  };
}

test('routes only subscribed events and emits a typed non-authorizing alert', () => {
  const engine = new SurveillanceEngine({ contracts: [contract()], maxEvents: 5 });
  assert.equal(engine.ingest(event('irrelevant', 'CANDLE')).length, 0);
  const [alert] = engine.ingest(event('e1'));
  assert.equal(alert.strategyId, 'strategy-a');
  assert.equal(alert.executionAuthorized, false);
  assert.equal(alert.state, 'TRIGGERED');
  assert.equal(engine.snapshot().alertCount, 1);
});

test('suppresses duplicate event ids and reports bounded-capacity backpressure', () => {
  const engine = new SurveillanceEngine({ contracts: [contract()], maxEvents: 1 });
  assert.equal(engine.ingest(event('e1')).length, 1);
  assert.deepEqual(engine.ingest(event('e1')), []);
  assert.throws(() => engine.ingest(event('e2')), /backpressure/);
  assert.equal(engine.snapshot().duplicateEvents, 1);
});

test('rejects duplicate strategy ids and malformed event timestamps', () => {
  assert.throws(() => new SurveillanceEngine({ contracts: [contract(), contract()], maxEvents: 1 }), /unique/);
  const engine = new SurveillanceEngine({ contracts: [contract()], maxEvents: 2 });
  assert.throws(() => engine.ingest({ ...event('bad'), receivedAt: 0 }), /timestamps/);
});

test('expires active alert at its deadline before evaluating later event', () => {
  const expiringContract: DetectionContract = {
    ...contract(),
    evaluate: (_input, state) => state === 'DORMANT'
      ? { state: 'TRIGGERED', reason: 'condition met', expiresAt: 200, evidence: { close: 12 } }
      : undefined,
  };
  const engine = new SurveillanceEngine({ contracts: [expiringContract], maxEvents: 5 });
  assert.equal(engine.ingest(event('trigger', 'PRICE', 100)).length, 1);
  assert.deepEqual(engine.ingest(event('after-expiry', 'PRICE', 200)), []);
  assert.equal(engine.snapshot().activeSetups, 0);
});

test('rejects out-of-order events before detector evaluation and exposes recovery handoff', () => {
  let evaluations = 0;
  const handedOff: string[] = [];
  const orderedContract: DetectionContract = {
    ...contract(),
    evaluate: () => { evaluations += 1; return undefined; },
  };
  const engine = new SurveillanceEngine({
    contracts: [orderedContract], maxEvents: 5,
    onOutOfOrder: (input) => handedOff.push(input.id),
  });
  engine.ingest(event('newer', 'PRICE', 200));
  assert.deepEqual(engine.ingest(event('older', 'PRICE', 100)), []);
  assert.deepEqual(handedOff, ['older']);
  assert.equal(evaluations, 1);
});
