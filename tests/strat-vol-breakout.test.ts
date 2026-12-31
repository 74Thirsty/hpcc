import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolBreakout } from '../core/trading/strategies/strat-vol-breakout.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-vol-breakout.ts';

const makeBars = (closes: number[], spread = 1): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + spread,
    low: close - spread,
    close,
    volume: 10,
  }));

const quote = { bid: 104, ask: 106, mid: 105, observedAt: 100, maxAge: 50 };

test('STRATEGY-093 emits LONG on a volatility-expanding upside breakout', () => {
  const closes = [...Array(59).fill(100), 105];
  const result = detectVolBreakout({ instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_vol_breakout');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 105);
  assert.equal(result.strength, 0.53);
  assert.equal(result.expectedHoldingPeriod, '1-5d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-093.md');
  assert.equal(result.evidence.move, 5);
  assert.equal(result.evidence.prevAtr, 2);
  const atr = 32 / 14;
  assert.ok(Math.abs(Number(result.evidence.atr) - atr) < 1e-9);
  assert.ok(Math.abs(result.stop - (105 - 1.2 * atr)) < 1e-9);
  assert.ok(Math.abs(result.target - (105 + 2.2 * atr)) < 1e-9);
});

test('STRATEGY-093 declines when the move is not large enough and validates malformed data', () => {
  const quiet = detectVolBreakout(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(quiet.status, 'NO_SIGNAL');
  assert.equal(quiet.reason, 'no_vol_breakout');
  assert.equal(quiet.evidence?.move, 0);
  assert.equal(quiet.evidence?.atr, 2);

  const short = detectVolBreakout(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[15] = { ...malformedBars[15], open: -10 };
  const malformed = detectVolBreakout({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const badQuote = detectVolBreakout(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote: { bid: Number.NaN, ask: 101 } },
    110,
  );
  assert.equal(badQuote.status, 'INSUFFICIENT_DATA');
  assert.equal(badQuote.reason, 'malformed_quote');
});
