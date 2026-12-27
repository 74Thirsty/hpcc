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
