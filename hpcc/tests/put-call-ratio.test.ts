import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPutCallRatio } from '../core/trading/strategies/put-call-ratio.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i, open: 100, high: 102, low: 98, close: 100, volume: 1 }));

test('STRATEGY-029 applies contrarian PCR thresholds and ATR risk levels', () => {
  const long = detectPutCallRatio({ instrument: 'XYZ', timeframe: '1d', bars, option: { putCallRatio: 1.3 } });
  assert.equal(long.status, 'SIGNAL');
  if (long.status !== 'SIGNAL') return;
  assert.equal(long.direction, 'LONG');
  assert.equal(long.entry, 100);
  assert.equal(long.stop, 96);
  assert.equal(long.target, 107.2);
  assert.equal(long.evidence.putCallRatio, 1.3);
  const short = detectPutCallRatio({ instrument: 'XYZ', timeframe: '1d', bars, market: { putCallRatio: 0.7 } });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') assert.equal(short.direction, 'SHORT');
});

test('STRATEGY-029 distinguishes missing, neutral and insufficient data', () => {
  const base = { instrument: 'XYZ', timeframe: '1d', bars };
  const neutral = detectPutCallRatio({ ...base, option: { putCallRatio: 1 } });
  const missing = detectPutCallRatio({ ...base });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') assert.equal(neutral.reason, 'put_call_neutral');
  assert.equal(missing.status, 'NO_SIGNAL');
  if (missing.status === 'NO_SIGNAL') assert.equal(missing.reason, 'missing_put_call_ratio');
  assert.equal(detectPutCallRatio({ ...base, bars: bars.slice(0, 19), option: { putCallRatio: 1.3 } }).status, 'INSUFFICIENT_DATA');
});
