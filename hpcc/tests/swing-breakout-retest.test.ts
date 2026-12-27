import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingBreakoutRetest } from '../core/trading/strategies/swing-breakout-retest.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-breakout-retest.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const quote = { bid: 135, ask: 136, observedAt: 100, maxAge: 50 };

test('STRATEGY-096 emits LONG on a breakout retest holding above prior highs', () => {
  const closes = [
    ...Array(30).fill(100),
    ...Array.from({ length: 20 }, (_, index) => 100 + (index + 1) * 1.5),
    128, 127, 128, 129, 130, 131, 132, 133, 134, 135,
  ];
  const result = detectSwingBreakoutRetest({ instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_breakout_retest');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 136);
  assert.equal(result.strength, 0.58);
  assert.equal(result.expectedHoldingPeriod, '2-10d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-096.md');
  assert.equal(result.evidence.priorHigh, 130);
  assert.equal(result.evidence.breakdownLevel, 100);
  assert.equal(result.evidence.last, 135);
  const atr = Number(result.evidence.atr14);
  assert.ok(atr > 0);
  assert.ok(Math.abs(result.stop - (130 - atr * 0.7)) < 1e-9);
  assert.ok(Math.abs(result.target - (136 + atr * 2.0)) < 1e-9);
});

test('STRATEGY-096 declines without breakout retest and validates malformed inputs', () => {
  const flat = detectSwingBreakoutRetest(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_breakout_retest');
  assert.equal(flat.evidence?.priorHigh, 100);

  const short = detectSwingBreakoutRetest(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[30] = { ...malformedBars[30], close: -1 };
  const malformed = detectSwingBreakoutRetest(
    { instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectSwingBreakoutRetest(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
