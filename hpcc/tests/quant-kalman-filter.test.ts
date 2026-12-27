import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuantKalmanFilter } from '../core/trading/strategies/quant-kalman-filter.ts';

const bars = (closes: number[]) => closes.map((close, index) => ({
  timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100,
}));

test('STRATEGY-040 signals LONG when price tops an upward-filtered Kalman estimate', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectQuantKalmanFilter({
    instrument: 'TEST', timeframe: '1d', bars: bars(closes),
    quote: { bid: 158.9, ask: 159.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'quant_kalman_filter');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-040.md');
  assert.ok(result.evidence.px > result.evidence.kalman);
  assert.ok(result.evidence.kalman > result.evidence.prevKalman);
  assert.equal(result.entry, 159);
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.8);
  assert.equal(result.strength, 0.42);
});

test('STRATEGY-040 signals SHORT on a downward Kalman trend and declines a flat neutral series', () => {
  const falling = Array.from({ length: 60 }, (_, index) => 200 - index);
  const short = detectQuantKalmanFilter({
    instrument: 'TEST', timeframe: '1d', bars: bars(falling), quote: { bid: 140.9, ask: 141.1 },
  });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.ok(short.evidence.px < short.evidence.kalman);
    assert.ok(short.evidence.kalman < short.evidence.prevKalman);
  }
  const flat = detectQuantKalmanFilter({
    instrument: 'TEST', timeframe: '1d', bars: bars(Array.from({ length: 60 }, () => 100)),
    quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') {
    assert.equal(flat.strategyId, 'quant_kalman_filter');
    assert.equal(flat.reason, 'kalman_neutral');
  }
});

test('STRATEGY-040 rejects insufficient, malformed bars, and invalid state-space parameters', () => {
  const insufficient = detectQuantKalmanFilter({
    instrument: 'TEST', timeframe: '1d', bars: bars(Array.from({ length: 59 }, () => 100)),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = bars(Array.from({ length: 60 }, (_, index) => 100 + index));
  malformedBars[10] = { ...malformedBars[10], low: 0 };
  const malformed = detectQuantKalmanFilter({ instrument: 'TEST', timeframe: '1d', bars: malformedBars });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');

  const badModel = detectQuantKalmanFilter({
    instrument: 'TEST', timeframe: '1d', bars: bars(Array.from({ length: 60 }, (_, index) => 100 + index)),
    stateSpaceModel: { q: -1 },
  });
  assert.equal(badModel.status, 'INSUFFICIENT_DATA');
  if (badModel.status === 'INSUFFICIENT_DATA') assert.equal(badModel.reason, 'malformed_state_space_model');
});
