import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOptionsMomentum } from '../core/trading/strategies/options-momentum.ts';

const rising = Array.from({ length: 30 }, (_, i) => ({ timestamp: i, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100 }));
const falling = rising.map((bar, i) => ({ ...bar, open: 200 - i, high: 201 - i, low: 199 - i, close: 200 - i }));

test('STRATEGY-025 emits source-defined long/short momentum with ATR stops and targets', () => {
  const long = detectOptionsMomentum({ instrument: 'OPT', timeframe: '1h', bars: rising, option: { symbol: 'OPT-C' } });
  const short = detectOptionsMomentum({ instrument: 'OPT', timeframe: '1h', bars: falling });
  assert.equal(long.status, 'SIGNAL');
  assert.equal(long.direction, 'LONG');
  assert.equal(long.evidence.roc10, ((129 - 119) / 119) * 100);
  assert.equal(long.stop, long.entry - 2);
  assert.equal(long.target, long.entry + 4);
  assert.equal(short.status, 'SIGNAL');
  assert.equal(short.direction, 'SHORT');
});

test('STRATEGY-025 rejects insufficient bars, neutral momentum, and missing ATR', () => {
  const tooShort = detectOptionsMomentum({ instrument: 'OPT', timeframe: '1d', bars: rising.slice(0, 29) });
  const neutral = detectOptionsMomentum({ instrument: 'OPT', timeframe: '1d', bars: Array.from({ length: 30 }, (_, i) => ({ ...rising[0], timestamp: i, close: 100, high: 101, low: 99 })) });
  const invalidAtr = detectOptionsMomentum({ instrument: 'OPT', timeframe: '1d', bars: rising.map((bar) => ({ ...bar, high: Number.NaN })) });
  assert.equal(tooShort.status, 'INSUFFICIENT_DATA');
  assert.equal(neutral.status, 'NO_SIGNAL');
  assert.equal(neutral.reason, 'no_options_momentum');
  assert.equal(invalidAtr.status, 'NO_SIGNAL');
  assert.equal(invalidAtr.reason, 'missing_atr');
});
