import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolBbSqueeze } from '../core/trading/strategies/strat-vol-bb-squeeze.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-vol-bb-squeeze.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const quote = { bid: 101, ask: 103, mid: 102, observedAt: 100, maxAge: 50 };

test('STRATEGY-092 emits LONG on a bandwidth squeeze release', () => {
  const closes = [...Array(59).fill(100), 102];
  const result = detectVolBbSqueeze({ instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_vol_bb_squeeze');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 102);
  assert.equal(result.strength, 0.54);
  assert.equal(result.expectedHoldingPeriod, '1-10d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-092.md');
  assert.ok(Math.abs(Number(result.evidence.bandwidth) - 0.017417) < 1e-5);
  assert.equal(result.evidence.prevBandwidth, 0);
  const atr = 29 / 14;
  assert.ok(Math.abs(result.stop - (102 - atr * 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - (102 + atr * 2.2)) < 1e-9);
});

test('STRATEGY-092 declines without squeeze release or direction and validates malformed data', () => {
  const pressured = [...Array(60)].map((_, index) => (index % 2 === 0 ? 100 : 110));
  const noSqueeze = detectVolBbSqueeze(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(pressured), quote },
    110,
  );
  assert.equal(noSqueeze.status, 'NO_SIGNAL');
  assert.equal(noSqueeze.reason, 'no_squeeze_release');

  const flat = detectVolBbSqueeze(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_direction');

  const short = detectVolBbSqueeze(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[8] = { ...malformedBars[8], timestamp: Number.NaN };
  const malformed = detectVolBbSqueeze({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectVolBbSqueeze(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
