import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPutCallRatio } from '../core/trading/strategies/put-call-ratio.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, open: 100, high: 102, low: 98, close: 100, volume: 1 }));

test('STRATEGY-029 applies contrarian PCR thresholds and ATR risk levels', () => {
  const long = detectPutCallRatio({ instrument: 'XYZ', timeframe: '1d', bars, option: { putCallRatio: 1.3 } });
  assert.equal(long.status, 'SIGNAL');
  assert.equal(long.strategyId, 'opt_volume_oi_put_call');
  assert.equal(long.strategyVersion, '1.0.0');
  if (long.status !== 'SIGNAL') return;
  assert.equal(long.direction, 'LONG');
  assert.equal(long.entry, 100);
  assert.equal(long.stop, 96);
  assert.equal(long.target, 107.2);
  assert.equal(long.strength, 0.42);
  assert.equal(long.expectedHoldingPeriod, '1-10d');
  assert.equal(long.evidence.putCallRatio, 1.3);
  assert.equal(long.evidence.ratioSource, 'option_put_call_ratio');
  assert.equal(long.evidence.source, 'stratagem:agent/strategies/STRATEGY-029.md');
  assert.equal(long.evidence.atr14, 4);

  const short = detectPutCallRatio({ instrument: 'XYZ', timeframe: '1d', bars, market: { putCallRatio: 0.7 } });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.equal(short.stop, 104);
    assert.equal(short.target, 92.8);
    assert.equal(short.evidence.ratioSource, 'market_put_call_ratio');
  }

  const computed = detectPutCallRatio({
    instrument: 'XYZ', timeframe: '1d', bars,
    quote: { mid: 101 },
    option: { putVolume: 300, callVolume: 200 },
  });
  assert.equal(computed.status, 'SIGNAL');
  if (computed.status === 'SIGNAL') {
    assert.equal(computed.direction, 'LONG');
    assert.equal(computed.entry, 101);
    assert.equal(computed.evidence.putCallRatio, 1.5);
    assert.equal(computed.evidence.ratioSource, 'computed_option_volume');
  }
});

test('STRATEGY-029 distinguishes missing, neutral and insufficient data', () => {
  const base = { instrument: 'XYZ', timeframe: '1d', bars };
  const neutral = detectPutCallRatio({ ...base, option: { putCallRatio: 1 } });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'put_call_neutral');
    assert.equal(neutral.evidence?.putCallRatio, 1);
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-029.md');
  }
  const missing = detectPutCallRatio({ ...base });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.strategyId, 'opt_volume_oi_put_call');
  assert.equal(missing.reason, 'missing_put_call_ratio');
  assert.deepEqual(missing.missingData, ['put_call_ratio']);
  const insufficient = detectPutCallRatio({ ...base, bars: bars.slice(0, 19), option: { putCallRatio: 1.3 } });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.deepEqual(insufficient.missingData, ['bars']);
});
