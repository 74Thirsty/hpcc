import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSniperMultiTimeframeConfluence } from '../core/trading/strategies/sniper-multitimeframe-confluence.ts';

const barsFromCloses = (closes: number[]) => closes.map((close, index) => ({
  timestamp: index + 1, high: close + 1, low: close - 1, close, open: close, volume: 100,
}));

test('STRATEGY-055 signals LONG when 60-bar proxy HTF and 20-bar LTF both rise', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: barsFromCloses(closes),
    quote: { bid: 158.9, ask: 159.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'sniper_multitimeframe_confluence');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-055.md');
  assert.equal(result.evidence.htfUp, true);
  assert.equal(result.evidence.ltfUp, true);
  assert.equal(result.evidence.htfWindow, 60);
  assert.equal(result.evidence.ltfWindow, 20);
  assert.equal(result.evidence.proxyUsed, true);
  assert.equal(result.entry, 159.1);
  assert.equal(result.stop, result.entry - result.evidence.atr14 * 1.1);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.6);
  assert.equal(result.strength, 0.57);
});

test('STRATEGY-055 supports an explicit HTF feed and marks proxyUsed false', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const htfBars = barsFromCloses(Array.from({ length: 12 }, (_, index) => 200 + index));
  const result = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: barsFromCloses(closes), htfBars,
    quote: { bid: 158.9, ask: 159.1 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') assert.equal(result.evidence.proxyUsed, false);
});

test('STRATEGY-055 declines when HTF and LTF directions conflict', () => {
  const closes = Array.from({ length: 60 }, (_, index) => index < 40 ? 100 + index : 139 - (index - 40) * 2);
  const result = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: barsFromCloses(closes),
    quote: { bid: 100.9, ask: 101.1 },
  });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.strategyId, 'sniper_multitimeframe_confluence');
    assert.equal(result.reason, 'no_multitimeframe_confluence');
  }
});

test('STRATEGY-055 rejects insufficient, malformed bars, and malformed HTF inputs', () => {
  const insufficient = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: barsFromCloses(Array.from({ length: 59 }, () => 100)),
  });
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') {
    assert.equal(insufficient.reason, 'insufficient_bars');
    assert.deepEqual(insufficient.missingData, ['bars']);
  }
  const malformedBars = barsFromCloses(Array.from({ length: 60 }, (_, index) => 100 + index));
  malformedBars[5] = { ...malformedBars[5], close: Number.NaN };
  const malformed = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: malformedBars,
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');

  const badHtf = detectSniperMultiTimeframeConfluence({
    instrument: 'TEST', timeframe: '15m', bars: barsFromCloses(Array.from({ length: 60 }, (_, index) => 100 + index)),
    htfBars: barsFromCloses([100]),
  });
  assert.equal(badHtf.status, 'INSUFFICIENT_DATA');
  if (badHtf.status === 'INSUFFICIENT_DATA') {
    assert.equal(badHtf.reason, 'insufficient_htf_bars');
    assert.deepEqual(badHtf.missingData, ['htfBars']);
  }
});
