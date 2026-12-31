import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTrendPsar } from '../core/trading/strategies/strat-trend-psar.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-trend-psar.ts';

const makeBars = (closes: number[], spread = 1): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + spread,
    low: close - spread,
    close,
    volume: 10,
  }));

const quote = { bid: 159, ask: 160, mid: 159.5, observedAt: 100, maxAge: 50 };

test('STRATEGY-090 emits LONG on a sustained PSAR uptrend', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectTrendPsar({ instrument: 'TEST', timeframe: '1h', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_trend_psar');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 159.5);
  assert.equal(result.strength, 0.5);
  assert.equal(result.expectedHoldingPeriod, '3-20d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-090.md');
  assert.equal(result.evidence.trend, 1);
  assert.equal(result.evidence.ep, 160);
  assert.ok(Number(result.evidence.psar) < 159);
  assert.ok(Math.abs(result.stop - (159.5 - 1.3 * 2)) < 1e-9);
  assert.ok(Math.abs(result.target - (159.5 + 2.5 * 2)) < 1e-9);
});

test('STRATEGY-090 flips SHORT on a sustained downtrend and validates missing data', () => {
  const downCloses = Array.from({ length: 60 }, (_, index) => 159 - index);
  const downQuote = { bid: 100, ask: 101, mid: 100.5, observedAt: 100, maxAge: 50 };
  const down = detectTrendPsar({ instrument: 'TEST', timeframe: '1h', bars: makeBars(downCloses), quote: downQuote }, 110);
  assert.equal(down.status, 'SIGNAL');
  if (down.status !== 'SIGNAL') return;
  assert.equal(down.direction, 'SHORT');
  assert.equal(down.evidence.trend, -1);
  assert.ok(down.stop > down.entry);
  assert.ok(down.target < down.entry);

  const short = detectTrendPsar(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[3] = { ...malformedBars[3], high: Number.POSITIVE_INFINITY };
  const malformed = detectTrendPsar({ instrument: 'TEST', timeframe: '1h', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectTrendPsar(
    { instrument: 'TEST', timeframe: '1h', bars: makeBars(Array(60).fill(100)), quote },
    1200,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
