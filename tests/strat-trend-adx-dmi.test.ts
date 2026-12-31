import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendAdxDmi } from '../core/trading/strategies/strat-trend-adx-dmi.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-trend-adx-dmi.ts';

const makeBars = (closes: number[], spread = 0.5): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + spread,
    low: close - spread,
    close,
    volume: 10,
  }));

const quote = { bid: 158.5, ask: 159.5, mid: 159, observedAt: 100, maxAge: 50 };

test('STRATEGY-087 emits LONG on a strong ADX/DMI uptrend with ATR exits', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectTrendAdxDmi({ instrument: 'TEST', timeframe: '1h', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_trend_adx_dmi');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 159);
  assert.equal(result.strength, 0.54);
  assert.equal(result.expectedHoldingPeriod, '5-20d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-087.md');
  assert.equal(result.evidence.adx, 100);
  assert.ok(Number(result.evidence.pdi) > Number(result.evidence.mdi));
  assert.ok(Math.abs(Number(result.evidence.pdi) - 200 / 3) < 1e-6);
  assert.ok(Math.abs(result.stop - (159 - 1.3 * 1.5)) < 1e-9);
  assert.ok(Math.abs(result.target - (159 + 2.5 * 1.5)) < 1e-9);
});

test('STRATEGY-087 declines on an oscillating range and validates missing/malformed data', () => {
  const oscillating = Array.from({ length: 60 }, (_, index) => (index % 2 === 0 ? 100 : 101));
  const neutral = detectTrendAdxDmi({ instrument: 'TEST', timeframe: '1h', bars: makeBars(oscillating), quote }, 110);
  assert.equal(neutral.status, 'NO_SIGNAL');
  assert.equal(neutral.reason, 'adx_no_trend');
  assert.ok(Number(neutral.evidence?.adx) < 20);

  const short = detectTrendAdxDmi({ instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(59).fill(100)), quote }, 110);
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[10] = { ...malformedBars[10], close: Number.NaN };
  const malformed = detectTrendAdxDmi({ instrument: 'TEST', timeframe: '1h', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectTrendAdxDmi({ instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(60).fill(100)), quote }, 500);
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
