import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSpreadDynamics } from '../core/trading/strategies/micro-spread-dynamics.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));
const snapshot = (spread: number, i: number) => ({ timestamp: i + 1, bid: 100 - spread / 2, ask: 100 + spread / 2, mid: 100 });

test('STRATEGY-018 evaluates quote-history spread regime and dispersion metrics', () => {
  const result = detectSpreadDynamics({
    instrument: 'EURUSD', timeframe: '1m', bars,
    quoteHistory: [0.1, 0.1, 0.1, 0.1, 0.5].map(snapshot),
  });
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'micro_spread_dynamics');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'spread_widening');
  assert.equal('direction' in result, false);
  assert.equal(result.evidence?.source, 'stratagem:agent/strategies/STRATEGY-018.md');
  assert.equal(result.evidence?.currentSpread, 0.5);
  assert.ok(Math.abs((result.evidence?.averageSpread as number) - 0.18) < 1e-12);
  assert.ok(Math.abs((result.evidence?.medianSpread as number) - 0.1) < 1e-12);
  assert.ok(Math.abs((result.evidence?.stdDev as number) - 0.16) < 1e-12);
  assert.equal(result.evidence?.zScore, 2);
  assert.equal(result.evidence?.spreadBps, 50);
  assert.ok(Math.abs((result.evidence?.trendSlopePerObservation as number) - 0.1) < 1e-12);
  assert.equal(result.evidence?.regime, 'widening');
});

test('STRATEGY-018 identifies stable spreads and reports missing/malformed histories', () => {
  const stable = detectSpreadDynamics({
    instrument: 'EURUSD', timeframe: '1m', bars,
    quoteHistory: [0.2, 0.2, 0.2, 0.2, 0.2].map(snapshot),
  });
  assert.equal(stable.status, 'NO_SIGNAL');
  if (stable.status === 'NO_SIGNAL') {
    assert.equal(stable.reason, 'spread_stable');
    assert.equal(stable.strategyId, 'micro_spread_dynamics');
    assert.equal(stable.evidence?.zScore, 0);
    assert.equal(stable.evidence?.regime, 'stable');
  }
  const missing = detectSpreadDynamics({ instrument: 'EURUSD', timeframe: '1m', bars });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['quote_history_time_series']);
  const malformed = detectSpreadDynamics({
    instrument: 'EURUSD', timeframe: '1m', bars,
    quoteHistory: [{ bid: 101, ask: 99 }, { bid: 0, ask: 0 }, { spread: Number.NaN }],
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformed.reason, 'insufficient_quote_history');
    assert.equal(malformed.evidence?.validObservations, 0);
  }
});
