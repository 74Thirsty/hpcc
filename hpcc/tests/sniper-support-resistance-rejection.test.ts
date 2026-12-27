import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSniperSupportResistanceRejection } from '../core/trading/strategies/sniper-support-resistance-rejection.ts';

const supportFixture = () => {
  const bars = Array.from({ length: 30 }, (_, index) => ({
    timestamp: index + 1, open: 99, high: 100, low: 98, close: 99, volume: 100,
  }));
  bars[0] = { ...bars[0], open: 99, high: 99, low: 95, close: 98 };
  bars[1] = { ...bars[1], open: 99, high: 105, low: 100, close: 101 };
  bars[29] = { ...bars[29], open: 96, high: 100, low: 94.5, close: 98 };
  return bars;
};

test('STRATEGY-056 signals LONG on a support rejection with an open-based rejection candle', () => {
  const result = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars: supportFixture(), quote: { bid: 98.0, ask: 98.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'sniper_support_resistance_rejection');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-056.md');
  assert.equal(result.evidence.levelHigh, 105);
  assert.equal(result.evidence.levelLow, 95);
  assert.equal(result.evidence.lastO, 96);
  assert.equal(result.evidence.lastC, 98);
  assert.equal(result.entry, 98.2);
  assert.equal(result.stop, 95 - result.evidence.atr14 * 0.2);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.0);
  assert.equal(result.strength, 0.56);
});

test('STRATEGY-056 signals SHORT on a resistance rejection', () => {
  const bars = Array.from({ length: 30 }, (_, index) => ({
    timestamp: index + 1, open: 99, high: 100, low: 98, close: 99, volume: 100,
  }));
  bars[0] = { ...bars[0], open: 99, high: 99, low: 95, close: 98 };
  bars[1] = { ...bars[1], open: 99, high: 105, low: 100, close: 101 };
  bars[29] = { ...bars[29], open: 102, high: 105.5, low: 100, close: 101 };
  const result = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars, quote: { bid: 100.9, ask: 101.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.direction, 'SHORT');
    assert.equal(result.stop, 105 + result.evidence.atr14 * 0.2);
    assert.equal(result.target, result.entry - result.evidence.atr14 * 1.0);
  }
});

test('STRATEGY-056 declines without a rejection and on missing/malformed inputs', () => {
  const bars = Array.from({ length: 30 }, (_, index) => ({
    timestamp: index + 1, open: 99, high: 100, low: 98, close: 99, volume: 100,
  }));
  bars[29] = { ...bars[29], open: 98.8, high: 99, low: 98.5, close: 99 };
  const noRejection = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars, quote: { bid: 98.9, ask: 99.1 },
  });
  assert.equal(noRejection.status, 'NO_SIGNAL');
  if (noRejection.status === 'NO_SIGNAL') {
    assert.equal(noRejection.strategyId, 'sniper_support_resistance_rejection');
    assert.equal(noRejection.reason, 'no_rejection');
  }

  const noOpen = supportFixture().map((bar, index) => {
    if (index !== 29) return bar;
    const { open: _open, ...rest } = bar;
    return rest;
  });
  const missingOpen = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars: noOpen as never, quote: { bid: 98.0, ask: 98.2 },
  });
  assert.equal(missingOpen.status, 'INSUFFICIENT_DATA');
  if (missingOpen.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingOpen.reason, 'missing_features');
    assert.ok(missingOpen.missingData?.includes('open'));
  }

  const insufficient = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars: supportFixture().slice(0, 10),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.equal(insufficient.reason, 'insufficient_bars');

  const malformed = supportFixture();
  malformed[5] = { ...malformed[5], high: 90, low: 100 };
  const bad = detectSniperSupportResistanceRejection({
    instrument: 'TEST', timeframe: '1h', bars: malformed,
  });
  assert.equal(bad.status, 'INSUFFICIENT_DATA');
  if (bad.status === 'INSUFFICIENT_DATA') assert.equal(bad.reason, 'malformed_market_data');
});
