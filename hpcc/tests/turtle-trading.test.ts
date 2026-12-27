import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTurtleTrading } from '../core/trading/strategies/turtle-trading.ts';

const quote = { bid: 160, ask: 160.2, observedAt: 1000, maxAge: 1000 };
const bars = Array.from({ length: 60 }, (_, index) => {
  const close = index === 59 ? 160 : 100 + (index % 5);
  return { timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100 };
});

test('STRATEGY-010 detects a close beyond the prior 20-bar Donchian high with ATR20 levels', () => {
  const result = detectTurtleTrading({ instrument: 'TEST', timeframe: '1d', bars, quote }, 1500);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'LONG');
    assert.equal(result.strategyId, 'adv_turtle_trading');
    assert.equal(result.evidence.entryUpper, Math.max(...bars.slice(-21, -1).map((bar) => bar.high)));
    assert.equal(result.stop, result.entry - result.evidence.atr20 * 2);
    assert.equal(result.target, result.entry + result.evidence.atr20 * 4);
  }
});

test('STRATEGY-010 returns no signal when prior Donchian boundaries are not broken', () => {
  const flat = bars.map((bar, index) => ({ ...bar, close: 100, high: index === 59 ? 100 : 101, low: 99 }));
  const result = detectTurtleTrading({ instrument: 'TEST', timeframe: '1d', bars: flat, quote }, 1500);
  assert.equal(result.status, 'NO_SIGNAL');
});
