import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBreakoutVolumeConfirmed } from '../core/trading/strategies/breakout-volume-confirmed-066.ts';

const makeInput = (lastVolume = 15) => {
  const bars = Array.from({ length: 50 }, (_, timestamp) => ({
    timestamp, high: 101, low: 99, close: 100, volume: 10,
  }));
  bars[49] = { timestamp: 49, high: 102.5, low: 100, close: 102, volume: lastVolume };
  return {
    instrument: 'TEST', timeframe: '5m', bars,
    quote: { bid: 101.9, ask: 102.1, observedAt: 50, maxAge: 10 },
  };
};

test('STRATEGY-066 signals on a 20-bar breakout confirmed by relative volume >= 1.2', () => {
  const result = detectBreakoutVolumeConfirmed(makeInput(), 55);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_breakout_volume_confirmed');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 102);
  assert.equal(result.strength, 0.6);
  assert.equal(result.evidence.hh, 101);
  assert.equal(result.evidence.ll, 99);
  assert.ok(Math.abs(Number(result.evidence.relativeVolume) - 1.5) < 1e-9);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.2)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-066.md');
});

test('STRATEGY-066 declines unconfirmed breakouts and reports missing volume/bars', () => {
  const weakVolume = detectBreakoutVolumeConfirmed(makeInput(10), 55);
  assert.equal(weakVolume.status, 'NO_SIGNAL');
  if (weakVolume.status === 'NO_SIGNAL') assert.equal(weakVolume.reason, 'no_volume_confirmed_breakout');
  const missingVolume = makeInput();
  delete (missingVolume.bars[49] as { volume?: number }).volume;
  const missingVolumeResult = detectBreakoutVolumeConfirmed(missingVolume, 55);
  assert.equal(missingVolumeResult.status, 'INSUFFICIENT_DATA');
  if (missingVolumeResult.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingVolumeResult.reason, 'missing_volume');
    assert.ok(missingVolumeResult.missingData?.includes('volume'));
  }
  const insufficient = detectBreakoutVolumeConfirmed({ ...makeInput(), bars: makeInput().bars.slice(0, 49) }, 55);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
});
