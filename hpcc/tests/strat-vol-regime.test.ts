import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolRegime } from '../core/trading/strategies/strat-vol-regime.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-vol-regime.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const quote = { bid: 111, ask: 113, mid: 112, observedAt: 100, maxAge: 50 };

test('STRATEGY-095 emits LONG in a rising volatility regime with positive five-bar drift', () => {
  const closes = [
    ...Array(45).fill(100),
    ...Array.from({ length: 14 }, (_, index) => (index % 2 === 0 ? 100 : 110)),
    112,
  ];
  const result = detectVolRegime({ instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_vol_regime');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 112);
  assert.equal(result.strength, 0.45);
  assert.equal(result.expectedHoldingPeriod, '2-10d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-095.md');
  assert.equal(result.evidence.rising, true);
  assert.equal(result.evidence.falling, false);
  const hv20 = Number(result.evidence.hv20);
  const prevHv = Number(result.evidence.prevHv);
  assert.ok(hv20 > prevHv * 1.1);
  const atr = Number(result.evidence.atr14);
  assert.ok(atr > 0);
  assert.ok(Math.abs(result.stop - (112 - atr * 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - (112 + atr * 2.0)) < 1e-9);
});

test('STRATEGY-095 declines in a neutral volatility regime and validates malformed data', () => {
  const flat = detectVolRegime(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'vol_regime_neutral');
  assert.equal(flat.evidence?.hv20, 0);
  assert.equal(flat.evidence?.prevHv, 0);

  const short = detectVolRegime(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[9] = { ...malformedBars[9], high: 98, low: 99 };
  const malformed = detectVolRegime({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectVolRegime(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
