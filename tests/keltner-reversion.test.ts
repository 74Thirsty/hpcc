import test from 'node:test';
import assert from 'node:assert/strict';
import { detectKeltnerReversion } from '../core/trading/strategies/keltner-reversion.ts';

function bars(count: number, closeAt: (index: number) => number) {
  return Array.from({ length: count }, (_, index) => {
    const close = closeAt(index);
    return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 10 };
  });
}
const quote = { bid: 200, ask: 202, observedAt: 100, maxAge: 100 };

test('STRATEGY-072 signals SHORT beyond the Keltner upper band with source-defined levels', () => {
  const result = detectKeltnerReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(50, (i) => i === 49 ? 200 : 100), quote }, 100);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'SHORT');
    assert.equal(result.strategyId, 'strat_mr_keltner');
    assert.equal(result.evidence.close, 200);
    assert.ok(result.target >= result.evidence.mid);
    assert.equal(result.stop, result.entry + result.evidence.atr14);
    assert.equal(result.target, Math.max(result.evidence.mid, result.entry - result.evidence.atr14 * 1.5));
  }
});

test('STRATEGY-072 declines when price is inside its Keltner channel', () => {
  const result = detectKeltnerReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(50, () => 100), quote }, 100);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'not_extended');
});
