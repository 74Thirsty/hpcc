import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendSupertrend } from '../core/trading/strategies/strat-trend-supertrend.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-trend-supertrend.ts';

const makeBars = (closes: number[], spread = 0.5): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + spread,
    low: close - spread,
    close,
    volume: 10,
  }));

const quote = { bid: 159, ask: 160, mid: 159.5, observedAt: 100, maxAge: 50 };

test('STRATEGY-091 emits LONG when the Supertrend direction stays up', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectTrendSupertrend({ instrument: 'TEST', timeframe: '1h', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_trend_supertrend');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 159.5);
  assert.equal(result.strength, 0.52);
  assert.equal(result.expectedHoldingPeriod, '3-20d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-091.md');
  assert.equal(result.evidence.direction, 1);
  assert.ok(Number(result.evidence.supertrend) > 0);
  assert.ok(Math.abs(result.stop - (159.5 - 1.3 * 1.5)) < 1e-9);
  assert.ok(Math.abs(result.target - (159.5 + 2.5 * 1.5)) < 1e-9);
});

test('STRATEGY-091 flips SHORT after a late downtrend and validates malformed data', () => {
  const downCloses = [
    ...Array(45).fill(100),
    ...Array.from({ length: 15 }, (_, index) => 100 - (index + 1) * 2),
  ];
  const downQuote = { bid: 70, ask: 71, mid: 70.5, observedAt: 100, maxAge: 50 };
  const down = detectTrendSupertrend(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(downCloses), quote: downQuote },
    110,
  );
  assert.equal(down.status, 'SIGNAL');
  if (down.status !== 'SIGNAL') return;
  assert.equal(down.direction, 'SHORT');
  assert.equal(down.evidence.direction, -1);
  assert.ok(down.stop > down.entry);
  assert.ok(down.target < down.entry);

  const short = detectTrendSupertrend(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[4] = { ...malformedBars[4], volume: -1 };
  const malformed = detectTrendSupertrend({ instrument: 'TEST', timeframe: '1h', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectTrendSupertrend(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(60).fill(100)), quote },
    999,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
