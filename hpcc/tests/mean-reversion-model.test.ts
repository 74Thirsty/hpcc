import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMeanReversionModel } from '../core/trading/strategies/mean-reversion-model.ts';

const quote = { bid: 79.9, ask: 80.1, observedAt: 1000, maxAge: 1000 };
function fixture(last: number) {
  return Array.from({ length: 60 }, (_, i) => {
    const close = i === 59 ? last : 100 + (i % 2) * 0.2;
    return { timestamp: i + 1, high: Math.max(close, 100) + 1, low: Math.min(close, 100) - 1, close, volume: 10 };
  });
}

test('STRATEGY-042 fades a 20-bar close z-score at the exact ±1.5 threshold with ATR levels', () => {
  const result = detectMeanReversionModel({ instrument: 'TEST', timeframe: '1d', bars: fixture(80), quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-042.md');
    assert.equal(result.entry, 80);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  }
});

test('STRATEGY-042 declines neutral z-score and stale quotes', () => {
  const flat = fixture(100.1);
  assert.equal(detectMeanReversionModel({ instrument: 'TEST', timeframe: '1d', bars: flat, quote }, 1500).status, 'NO_SIGNAL');
  assert.equal(detectMeanReversionModel({ instrument: 'TEST', timeframe: '1d', bars: fixture(80), quote: { ...quote, maxAge: 1 } }, 1500).status, 'INSUFFICIENT_DATA');
});
