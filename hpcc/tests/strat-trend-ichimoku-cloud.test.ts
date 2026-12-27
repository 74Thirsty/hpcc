import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendIchimokuCloud } from '../core/trading/strategies/strat-trend-ichimoku-cloud.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-trend-ichimoku-cloud.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 0.5,
    low: close - 0.5,
    close,
    volume: 10,
  }));

const quote = { bid: 218.5, ask: 219.5, mid: 219, observedAt: 100, maxAge: 50 };

test('STRATEGY-089 emits LONG above the Ichimoku cloud with tenkan over kijun', () => {
  const closes = Array.from({ length: 120 }, (_, index) => 100 + index);
  const result = detectTrendIchimokuCloud({ instrument: 'TEST', timeframe: '1h', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_trend_ichimoku_cloud');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 219);
  assert.equal(result.strength, 0.53);
  assert.equal(result.expectedHoldingPeriod, '5-30d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-089.md');
  assert.equal(result.evidence.px, 219);
  assert.equal(result.evidence.tenkan, 215);
  assert.equal(result.evidence.kijun, 206.5);
  assert.equal(result.evidence.spanA, 210.75);
  assert.equal(result.evidence.spanB, 193.5);
  assert.ok(Math.abs(result.stop - (219 - 1.4 * 1.5)) < 1e-9);
  assert.ok(Math.abs(result.target - (219 + 2.5 * 1.5)) < 1e-9);
});

test('STRATEGY-089 declines in a neutral cloud and validates missing/malformed data', () => {
  const flat = detectTrendIchimokuCloud(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(120).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'ichimoku_neutral');
  assert.equal(flat.evidence?.spanA, 100);
  assert.equal(flat.evidence?.spanB, 100);

  const short = detectTrendIchimokuCloud(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(119).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(120).fill(100));
  malformedBars[0] = { ...malformedBars[0], high: 99 };
  const malformed = detectTrendIchimokuCloud({ instrument: 'TEST', timeframe: '1h', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectTrendIchimokuCloud(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(120).fill(100)), quote },
    999,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
