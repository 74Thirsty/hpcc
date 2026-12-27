import test from 'node:test';
import assert from 'node:assert/strict';
import { SurveillanceEngine } from '../core/trading/surveillance.ts';
import { STRATEGY_004_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/elliott-wave-proxy-contract.ts';

test('STRATEGY-004 surveillance binds only heuristic proxy and labels alert as not validated wave count', () => {
  const engine = new SurveillanceEngine({ contracts: [STRATEGY_004_SURVEILLANCE_CONTRACT], maxEvents: 1 });
  const closes = Array.from({ length: 120 }, (_, i) => 100 + i * 0.03 + (i % 10 < 5 ? i % 5 : 5 - (i % 10)));
  const bars = closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 }));
  const now = Date.now();
  const alerts = engine.ingest({
    id: 'elliott-candle-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: { timeframe: '1d', bars, quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: now, maxAge: 60_000 } },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'adv_elliott_wave_analysis');
  assert.equal(alerts[0].executionAuthorized, false);
  assert.equal(alerts[0].evidence.validatedWaveLabel, false);
});
