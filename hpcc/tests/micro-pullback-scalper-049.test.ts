import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectMicroPullbackScalper } from '../core/trading/strategies/micro-pullback-scalper-049.ts';

test('STRATEGY-049 recognizes rising EMA9 trend with a recent pullback and continuation', () => {
  const closes = [90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,116,115,114,115,116];
  const bars = closes.map((close, i) => ({ high: close + 1, low: close - 1, close, volume: 100 + i }));
  const result = detectMicroPullbackScalper({ bars, instrument: 'XYZ', timeframe: '1m', quoteQuality: { ask: 116.1, bid: 115.9 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.signal_direction, 'LONG');
  assert.equal(result.proposed_entry, 116.1);
  assert.ok(result.target > result.proposed_entry);
  assert.ok(result.stop_or_invalidation < result.proposed_entry);
});

test('STRATEGY-049 declines insufficient bars and non-pullback conditions', () => {
  const input = { bars: [], instrument: 'XYZ', timeframe: '1m', quoteQuality: {} };
  const result = detectMicroPullbackScalper(input);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'missing_features');
});
