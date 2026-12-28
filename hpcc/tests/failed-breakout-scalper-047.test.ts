import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFailedBreakoutScalper } from '../core/trading/strategies/failed-breakout-scalper-047.ts';

test('STRATEGY-047 detects failed upside break and builds source-defined short levels', () => {
  const bars = Array.from({ length: 25 }, (_, i) => ({
    h: i === 23 ? 110 : 105,
    l: i === 23 ? 100 : 95,
    c: 100,
  }));
  bars[24] = { h: 110, l: 99, c: 104 };
  const result = detectFailedBreakoutScalper({
    bars,
    instrument: 'TEST',
    timeframe: '5m',
    quoteQuality: { ask: 105, bid: 104 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.signal_direction, 'SHORT');
  assert.equal(result.proposed_entry, 104);
  assert.ok(result.stop_or_invalidation > 110);
  assert.equal(result.target, 104 - result.supporting_evidence[0].atr14 * 0.8);
});

test('STRATEGY-047 declines without a failed breakout and below the 25-bar boundary', () => {
  const inside = Array.from({ length: 25 }, () => ({ h: 110, l: 90, c: 100 }));
  inside[23] = { h: 104, l: 99, c: 100 };
  inside[24] = { h: 106, l: 98, c: 101 };
  const noSetup = detectFailedBreakoutScalper({
    bars: inside, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 101.1, bid: 100.9 },
  });
  assert.equal(noSetup.status, 'NO_SIGNAL');
  assert.equal(noSetup.reason, 'no_failed_breakout');

  const short = detectFailedBreakoutScalper({
    bars: inside.slice(0, 24), instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 101.1, bid: 100.9 },
  });
  assert.equal(short.status, 'NO_SIGNAL');
  assert.equal(short.reason, 'insufficient_bars');
});

test('STRATEGY-047 signals on exactly 25 bars at the failed-breakout boundary', () => {
  const bars = Array.from({ length: 25 }, () => ({ h: 105, l: 95, c: 100 }));
  bars[23] = { h: 110, l: 100, c: 100 };
  bars[24] = { h: 110, l: 99, c: 104 };
  const result = detectFailedBreakoutScalper({
    bars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 105, bid: 104 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.signal_direction, 'SHORT');
  assert.equal(result.supporting_evidence[0].rangeHigh, 110);
  assert.equal(result.supporting_evidence[0].rangeLow, 95);
});
