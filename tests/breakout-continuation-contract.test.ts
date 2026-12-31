import test from 'node:test';
import assert from 'node:assert/strict';
import { SurveillanceEngine } from '../core/trading/surveillance.ts';
import { STRATEGY_002_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/breakout-continuation-contract.ts';

test('STRATEGY-002 contract routes source detector signal into non-authorizing surveillance alert', () => {
  const engine = new SurveillanceEngine({ contracts: [STRATEGY_002_SURVEILLANCE_CONTRACT], maxEvents: 2 });
  const closes = [...Array(55).fill(100), 101.2, 101.3, 101.2, 101.3, 101.5];
  const bars = closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 }));
  const now = Date.now();
  const alerts = engine.ingest({
    id: 'breakout-candle-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: { timeframe: '1d', bars, quote: { bid: 101.4, ask: 101.6, observedAt: now, maxAge: 60_000 } },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'adv_breakout_continuation');
  assert.equal(alerts[0].reason, 'breakout_continuation_retest_hold');
  assert.equal(alerts[0].executionAuthorized, false);
  assert.equal((alerts[0].evidence.detectorResult as { status: string }).status, 'SIGNAL');
});
