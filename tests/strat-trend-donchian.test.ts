import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendDonchian } from '../core/trading/strategies/strat-trend-donchian.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-trend-donchian.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const quote = { bid: 109, ask: 111, mid: 110, observedAt: 100, maxAge: 50 };

test('STRATEGY-088 emits LONG on a 20-bar Donchian channel breakout', () => {
  const closes = [...Array(59).fill(100), 110];
  const result = detectTrendDonchian({ instrument: 'TEST', timeframe: '1h', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_trend_donchian');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 110);
  assert.equal(result.strength, 0.55);
  assert.equal(result.expectedHoldingPeriod, '5-30d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-088.md');
  assert.equal(result.evidence.upper, 101);
  assert.equal(result.evidence.lower, 99);
  assert.equal(result.evidence.px, 110);
  const atr = 37 / 14;
  assert.ok(Math.abs(result.stop - (110 - atr * 1.5)) < 1e-9);
  assert.ok(Math.abs(result.target - (110 + atr * 3)) < 1e-9);
});

test('STRATEGY-088 declines without a breakout and handles malformed/missing inputs', () => {
  const flat = detectTrendDonchian(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_donchian_trend');
  assert.equal(flat.evidence?.upper, 101);
  assert.equal(flat.evidence?.lower, 99);

  const short = detectTrendDonchian(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[20] = { ...malformedBars[20], low: -5 };
  const malformed = detectTrendDonchian({ instrument: 'TEST', timeframe: '1h', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const badQuote = detectTrendDonchian(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(60).fill(100)), quote: { bid: 102, ask: 101 } },
    110,
  );
  assert.equal(badQuote.status, 'INSUFFICIENT_DATA');
  assert.equal(badQuote.reason, 'malformed_quote');
});
