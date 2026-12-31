import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStratBreakoutLiquiditySweep } from '../core/trading/strategies/strat-breakout-liquidity-sweep.ts';

const baseBars = () => Array.from({ length: 30 }, (_, index) => ({
  timestamp: index + 1, high: 102, low: 100, close: 101, open: 101, volume: 100,
}));

test('STRATEGY-060 signals LONG on a liquidity sweep below the prior low with a reclaim', () => {
  const bars = baseBars();
  bars[10] = { ...bars[10], high: 101, low: 99, close: 100 };
  bars[29] = { ...bars[29], high: 101, low: 98, close: 100.5 };
  const result = detectStratBreakoutLiquiditySweep({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 100.5, ask: 100.7 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_liquidity_sweep');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-060.md');
  assert.equal(result.evidence.hh, 102);
  assert.equal(result.evidence.ll, 99);
  assert.equal(result.evidence.lc, 100.5);
  assert.equal(result.evidence.lh, 101);
  assert.equal(result.evidence.llow, 98);
  assert.equal(result.evidence.sweepLow, true);
  assert.equal(result.evidence.sweepHigh, false);
  assert.equal(result.entry, 100.6);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.1);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 2.0);
  assert.equal(result.strength, 0.52);
});

test('STRATEGY-060 signals SHORT on a sweep above the prior high and incomplete setup declines', () => {
  const bars = baseBars();
  bars[29] = { ...bars[29], high: 103, low: 100, close: 101 };
  const short = detectStratBreakoutLiquiditySweep({
    instrument: 'TEST', timeframe: '1d', bars, quote: { bid: 100.9, ask: 101.1 },
  });
  assert.equal(short.status, 'SIGNAL');
  if (short.status === 'SIGNAL') {
    assert.equal(short.direction, 'SHORT');
    assert.equal(short.evidence.sweepHigh, true);
    assert.ok(short.stop > short.entry);
    assert.ok(short.target < short.entry);
  }
  const neutralBars = baseBars();
  neutralBars[29] = { ...neutralBars[29], high: 101.5, low: 100.5, close: 101 };
  const neutral = detectStratBreakoutLiquiditySweep({
    instrument: 'TEST', timeframe: '1d', bars: neutralBars, quote: { bid: 100.9, ask: 101.1 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.strategyId, 'strat_breakout_liquidity_sweep');
    assert.equal(neutral.reason, 'no_liquidity_sweep_setup');
  }
});

test('STRATEGY-060 rejects insufficient and malformed bars', () => {
  const insufficient = detectStratBreakoutLiquiditySweep({
    instrument: 'TEST', timeframe: '1d', bars: baseBars().slice(0, 29),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = baseBars();
  malformedBars[3] = { ...malformedBars[3], low: Number.NaN };
  const malformed = detectStratBreakoutLiquiditySweep({
    instrument: 'TEST', timeframe: '1d', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
