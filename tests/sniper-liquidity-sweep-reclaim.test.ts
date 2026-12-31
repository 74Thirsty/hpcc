import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSniperLiquiditySweepReclaim } from '../core/trading/strategies/sniper-liquidity-sweep-reclaim.ts';

const baseBars = () => Array.from({ length: 30 }, (_, index) => ({
  timestamp: index + 1, high: 102, low: 100, close: 101, open: 101, volume: 100,
}));

test('STRATEGY-054 signals LONG on a sweep of the prior low that reclaims the level', () => {
  const bars = baseBars();
  bars[28] = { ...bars[28], high: 101.5, low: 98, close: 100.5 };
  bars[29] = { ...bars[29], high: 102, low: 99.5, close: 101.5, volume: 200 };
  const result = detectSniperLiquiditySweepReclaim({
    instrument: 'TEST', timeframe: '15m', bars, quote: { bid: 101.6, ask: 101.7 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'sniper_liquidity_sweep_reclaim');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-054.md');
  assert.equal(result.evidence.high, 102);
  assert.equal(result.evidence.low, 98);
  assert.equal(result.evidence.prevH, 101.5);
  assert.equal(result.evidence.prevL, 98);
  assert.equal(result.evidence.lastC, 101.5);
  assert.equal(result.evidence.rvol, 2);
  assert.equal(result.entry, 101.7);
  assert.equal(result.stop, Math.min(98, 99.5) - result.evidence.atr14 * 0.2);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.2);
  assert.equal(result.strength, 0.62);
});

test('STRATEGY-054 signals SHORT on a sweep of the prior high that closes back below', () => {
  const bars = baseBars();
  bars[0] = { ...bars[0], low: 98 };
  bars[28] = { ...bars[28], high: 104, low: 100, close: 100.5 };
  bars[29] = { ...bars[29], high: 103, low: 99.5, close: 100 };
  const result = detectSniperLiquiditySweepReclaim({
    instrument: 'TEST', timeframe: '15m', bars, quote: { bid: 99.9, ask: 100.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'SHORT');
    assert.equal(result.stop, Math.max(104, 103) + result.evidence.atr14 * 0.2);
    assert.equal(result.target, result.entry - result.evidence.atr14 * 1.2);
  }
});

test('STRATEGY-054 declines without a sweep reclaim and on missing/malformed data', () => {
  const bars = baseBars();
  bars[0] = { ...bars[0], low: 95 };
  bars[28] = { ...bars[28], high: 101, low: 100, close: 100.5 };
  bars[29] = { ...bars[29], high: 100, low: 96, close: 97 };
  const neutral = detectSniperLiquiditySweepReclaim({
    instrument: 'TEST', timeframe: '15m', bars, quote: { bid: 96.9, ask: 97.1 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.strategyId, 'sniper_liquidity_sweep_reclaim');
    assert.equal(neutral.reason, 'no_sweep_reclaim');
  }
  const insufficient = detectSniperLiquiditySweepReclaim({
    instrument: 'TEST', timeframe: '15m', bars: baseBars().slice(0, 10),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = baseBars();
  malformedBars[4] = { ...malformedBars[4], high: 99, low: 102 };
  const malformed = detectSniperLiquiditySweepReclaim({
    instrument: 'TEST', timeframe: '15m', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
