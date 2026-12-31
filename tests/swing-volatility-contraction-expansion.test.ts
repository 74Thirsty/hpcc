import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingVolatilityContractionExpansion } from '../core/trading/strategies/swing-volatility-contraction-expansion.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-volatility-contraction-expansion.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const contractionCloses: number[] = [];
for (let index = 0; index < 45; index += 1) contractionCloses.push(index % 2 === 0 ? 110 : 100);
for (let index = 45; index < 64; index += 1) contractionCloses.push(110 + (index - 44) * 0.15);
contractionCloses.push(120);

const quote = { bid: 120, ask: 121, observedAt: 100, maxAge: 50 };

test('STRATEGY-101 emits LONG on realized-volatility contraction plus upside expansion', () => {
  const result = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(contractionCloses), quote },
    110,
  );
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_volatility_contraction_expansion');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 121);
  assert.equal(result.strength, 0.57);
  assert.equal(result.expectedHoldingPeriod, '3-20d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-101.md');
  assert.equal(result.evidence.last, 120);
  const rv20 = Number(result.evidence.rv20);
  const rv60 = Number(result.evidence.rv60);
  assert.ok(rv20 > 0 && rv60 > 0);
  assert.ok(rv20 < rv60 * 0.8);
  const atr = Number(result.evidence.atr14);
  assert.ok(atr > 0);
  assert.ok(Math.abs(result.stop - (121 - atr * 1.3)) < 1e-9);
  assert.ok(Math.abs(result.target - (121 + atr * 2.6)) < 1e-9);
});

test('STRATEGY-101 declines without contraction/expansion and validates malformed data', () => {
  const flat = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(65).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_vcp_expansion');
  assert.equal(flat.evidence?.rv20, 0);
  assert.equal(flat.evidence?.rv60, 0);

  const short = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'missing_features');
  assert.ok(short.missingData?.includes('bars>=61'));

  const tooShort = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(tooShort.status, 'INSUFFICIENT_DATA');
  assert.equal(tooShort.reason, 'insufficient_bars');
  assert.deepEqual(tooShort.missingData, ['bars']);

  const malformedBars = makeBars(Array(65).fill(100));
  malformedBars[20] = { ...malformedBars[20], close: Number.NaN };
  const malformed = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectSwingVolatilityContractionExpansion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(65).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
