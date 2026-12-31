import test from 'node:test';
import assert from 'node:assert/strict';
import { detectThetaDecay } from '../core/trading/strategies/opt-theta-decay.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));

test('STRATEGY-026 evaluates theta decay as a non-directional short-premium diagnostic', () => {
  const result = detectThetaDecay({
    instrument: 'SPX', timeframe: '1d', bars,
    option: { theta: -0.05, dte: 30 },
  });
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'opt_theta_decay');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'theta_decay_non_directional');
  assert.equal('direction' in result, false);
  assert.equal(result.evidence?.source, 'stratagem:agent/strategies/STRATEGY-026.md');
  assert.equal(result.evidence?.theta, -0.05);
  assert.equal(result.evidence?.dte, 30);
  assert.ok(Math.abs((result.evidence?.estimatedRemainingDecay as number) + 1.5) < 1e-12);
  assert.equal(result.evidence?.isThetaDecayObserved, true);
});

test('STRATEGY-026 declines non-decaying options and reports missing/malformed inputs', () => {
  const positiveTheta = detectThetaDecay({
    instrument: 'SPX', timeframe: '1d', bars, option: { theta: 0.01, dte: 30 },
  });
  assert.equal(positiveTheta.status, 'NO_SIGNAL');
  if (positiveTheta.status === 'NO_SIGNAL') {
    assert.equal(positiveTheta.reason, 'no_theta_decay_signal');
    assert.equal(positiveTheta.strategyId, 'opt_theta_decay');
    assert.equal(positiveTheta.evidence?.isThetaDecayObserved, false);
  }
  const expired = detectThetaDecay({
    instrument: 'SPX', timeframe: '1d', bars, option: { theta: -0.05, dte: 0 },
  });
  assert.equal(expired.status, 'NO_SIGNAL');
  if (expired.status === 'NO_SIGNAL') assert.equal(expired.reason, 'no_theta_decay_signal');

  const missing = detectThetaDecay({ instrument: 'SPX', timeframe: '1d', bars, option: { theta: -0.05 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.strategyId, 'opt_theta_decay');
  assert.equal(missing.reason, 'missing_theta_or_dte');
  assert.deepEqual(missing.missingData, ['dte']);
  const malformed = detectThetaDecay({
    instrument: 'SPX', timeframe: '1d', bars: bars.slice(0, 10), option: { theta: -0.05, dte: 30 },
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.deepEqual(malformed.missingData, ['bars']);
});
