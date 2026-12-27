import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolContraction } from '../core/trading/strategies/strat-vol-contraction.ts';
import type { StrategyBar } from '../core/trading/strategies/strat-vol-contraction.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const quote = { bid: 113, ask: 115, mid: 114, observedAt: 100, maxAge: 50 };

test('STRATEGY-094 detects historical-volatility contraction and returns setup-only metrics', () => {
  const closes: number[] = [];
  for (let index = 0; index < 50; index += 1) closes.push(index % 2 === 0 ? 100 : 110);
  for (let index = 50; index < 60; index += 1) closes.push(110 + (index - 49) * 0.5);
  const result = detectVolContraction({ instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote }, 110);
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'strat_vol_contraction');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.reason, 'vol_contraction_setup_only');
  assert.ok(result.missingData?.includes('breakout_confirmation'));
  assert.equal(result.evidence?.source, 'stratagem:agent/strategies/STRATEGY-094.md');
  assert.equal(result.evidence?.setupDetected, true);
  assert.equal(result.evidence?.directional, false);
  assert.equal(result.evidence?.threshold, 0.8);
  const hv20 = Number(result.evidence?.hv20);
  const priorHv = Number(result.evidence?.priorHv);
  assert.ok(hv20 > 0 && priorHv > hv20);
  assert.ok(hv20 < priorHv * 0.8);
  assert.ok(Math.abs(Number(result.evidence?.contractionRatio) - hv20 / priorHv) < 1e-12);
  assert.match(String(result.evidence?.note), /breakout confirmation/);
});

test('STRATEGY-094 declines without contraction and validates missing/malformed data', () => {
  const flat = detectVolContraction(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_vol_contraction');
  assert.equal(flat.evidence?.setupDetected, false);
  assert.equal(flat.evidence?.hv20, 0);
  assert.equal(flat.evidence?.priorHv, 0);

  const short = detectVolContraction(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[12] = { ...malformedBars[12], low: 0 };
  const malformed = detectVolContraction({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectVolContraction(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
