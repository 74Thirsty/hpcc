import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVwapReclaim } from '../core/trading/strategies/vwap-reclaim.ts';
import { createTradingLifecycle, createDeterministicSimulator } from '../core/trading/lifecycle.ts';
import type { MarketBar, Quote } from '../core/trading/strategies/vwap-reclaim.ts';

const barsForLong = (): MarketBar[] => {
  const bars = Array.from({ length: 29 }, (_, i) => ({
    timestamp: i + 1, high: 100.2, low: 99.8, close: i === 28 ? 99.5 : 100,
    volume: 100,
  }));
  bars.push({ timestamp: 30, high: 101.3, low: 100.8, close: 101.2, volume: 200 });
  return bars;
};
const quote: Quote = { bid: 101.19, ask: 101.21, observedAt: 30, maxAge: 5 };

 test('detects the source-defined VWAP reclaim and returns entry, invalidation, target and provenance', () => {
  const signal = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong(), quote });
  assert.equal(signal.status, 'SIGNAL');
  if (signal.status !== 'SIGNAL') return;
  assert.equal(signal.strategyId, 'scalp_vwap_reclaim');
  assert.equal(signal.direction, 'LONG');
  assert.ok(signal.stop < signal.entry && signal.target > signal.entry);
  assert.equal(signal.evidence.source, 'stratagem:agent/strategies/STRATEGY-052.md');
});

test('returns no signal when price does not reclaim or reject VWAP', () => {
  const bars = barsForLong().map((bar) => ({ ...bar, close: 100 }));
  const signal = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars, quote });
  assert.equal(signal.status, 'NO_SIGNAL');
});

test('fails closed on insufficient bars or stale quotes', () => {
  const insufficient = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong().slice(0, 29), quote });
  const stale = detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong(), quote: { ...quote, observedAt: 1 } });
  assert.equal(insufficient.status, 'NO_SIGNAL');
  if (insufficient.status !== 'NO_SIGNAL') throw new Error('expected insufficient-data no-signal result');
  assert.equal(insufficient.reason, 'insufficient_bars');
  assert.equal(stale.status, 'NO_SIGNAL');
  if (stale.status !== 'NO_SIGNAL') throw new Error('expected stale-quote no-signal result');
  assert.equal(stale.reason, 'stale_quote');
});

test('runs a deterministic authorized signal through risk, simulated execution and position reconciliation', async () => {
  const flow = createTradingLifecycle({
    simulator: createDeterministicSimulator(),
    authorize: async () => ({ allowed: true, decisionId: 'auth-test-1' }),
    risk: async () => ({ allowed: true, quantity: 1, maxLoss: 1.25, decisionId: 'risk-test-1' }),
  });
  const result = await flow.process({
    assignmentId: 'fixture-task-1', signal: detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong(), quote }),
    account: { id: 'sim-account', buyingPower: 1000 },
  });
  assert.equal(result.status, 'POSITION_OPEN');
  assert.equal(result.execution.mode, 'SIMULATED');
  assert.equal(result.position.quantity, 1);
  assert.equal(result.position.strategyId, 'scalp_vwap_reclaim');
  assert.deepEqual(result.transitions.map((item) => item.to), ['DETECTED', 'AUTHORIZED', 'RISK_APPROVED', 'SIMULATED_FILL', 'POSITION_OPEN']);
});

test('does not execute when authorization or risk denies the signal', async () => {
  const flow = createTradingLifecycle({
    simulator: createDeterministicSimulator(),
    authorize: async () => ({ allowed: false, decisionId: 'denied' }),
    risk: async () => ({ allowed: false, quantity: 0, maxLoss: 0, decisionId: 'not-used' }),
  });
  const result = await flow.process({
    assignmentId: 'fixture-task-2', signal: detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong(), quote }),
    account: { id: 'sim-account', buyingPower: 1000 },
  });
  assert.equal(result.status, 'DENIED');
  assert.equal(result.transitions.some((item) => item.to === 'SIMULATED_FILL'), false);
});
