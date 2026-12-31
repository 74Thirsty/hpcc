import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingMultitimeframeMomentum } from '../core/trading/strategies/swing-multitimeframe-momentum.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-multitimeframe-momentum.ts';

const makeBars = (closes: number[], spread = 0.5): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + spread,
    low: close - spread,
    close,
    volume: 10,
  }));

const quote = { bid: 179, ask: 180, observedAt: 100, maxAge: 50 };

test('STRATEGY-098 emits LONG on aligned higher- and lower-timeframe momentum', () => {
  const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
  const bars = makeBars(closes);
  const result = detectSwingMultitimeframeMomentum({ instrument: 'TEST', timeframe: '1d', bars, quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_multitimeframe_momentum');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 180);
  assert.equal(result.strength, 0.61);
  assert.equal(result.expectedHoldingPeriod, '3-15d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-098.md');
  assert.equal(result.evidence.last, 179);
  assert.ok(Number(result.evidence.e20) > Number(result.evidence.e50));
  assert.equal(result.evidence.atr14, 1.5);
  assert.equal(result.evidence.longHtf, true);
  assert.equal(result.evidence.shortHtf, false);
  assert.equal(result.evidence.htfProxyBacked, true);
  assert.ok(Math.abs(result.stop - (Number(result.evidence.e20) - 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - 183.6) < 1e-9);

  const withFeed = detectSwingMultitimeframeMomentum(
    { instrument: 'TEST', timeframe: '1d', bars, quote, htfBars: makeBars(closes) },
    110,
  );
  assert.equal(withFeed.status, 'SIGNAL');
  if (withFeed.status === 'SIGNAL') {
    assert.equal(withFeed.evidence.htfProxyBacked, false);
    assert.equal(withFeed.evidence.higherTimeframeFeedProvided, true);
  }
});

test('STRATEGY-098 declines without multi-timeframe alignment and validates malformed data', () => {
  const flat = detectSwingMultitimeframeMomentum(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(80).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_multitimeframe_momentum');

  const short = detectSwingMultitimeframeMomentum(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'missing_features');
  assert.ok(short.missingData?.includes('bars'));

  const malformedBars = makeBars(Array(80).fill(100));
  malformedBars[10] = { ...malformedBars[10], high: 90, low: 100 };
  const malformed = detectSwingMultitimeframeMomentum(
    { instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectSwingMultitimeframeMomentum(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(80).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
