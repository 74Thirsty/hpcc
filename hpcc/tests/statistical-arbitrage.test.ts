import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStatisticalArbitrage } from '../core/trading/strategies/statistical-arbitrage.ts';

const baseSeries = (length: number, start: number, rate: number) =>
  Array.from({ length }, (_, index) => start * (1 + rate) ** index);

const buildBasketFixture = (withDivergence: boolean) => {
  const length = 80;
  const factor = baseSeries(length, 100, 0.002);
  const targetCloses = factor.map((value, index) => {
    if (index === length - 1) return withDivergence ? value * 0.85 : value;
    return value * (index % 2 === 0 ? 1.002 : 0.998);
  });
  const bars = targetCloses.map((close, index) => ({
    timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 100,
  }));
  const basketA = baseSeries(length, 100, 0.002);
  const basketB = baseSeries(length, 50, 0.002);
  return { bars, targetCloses, basketA, basketB };
};

test('STRATEGY-045 signals LONG when the basket spread z-score is <= -1.5', () => {
  const fixture = buildBasketFixture(true);
  const result = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d', bars: fixture.bars,
    quote: { bid: 100.9, ask: 101.1, observedAt: 80, maxAge: 10 },
    basket: [
      { instrument: 'TARGET', closes: fixture.targetCloses },
      { instrument: 'A', closes: fixture.basketA },
      { instrument: 'B', closes: fixture.basketB },
    ],
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'quant_statistical_arbitrage');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-045.md');
  assert.ok(result.evidence.zscore <= -1.5);
  assert.equal(result.evidence.basketSize, 3);
  assert.equal(result.evidence.spreadWindow, 20);
  assert.equal(result.entry, 101);
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  assert.equal(result.strength, 0.45);
});

test('STRATEGY-045 declines a neutral basket spread', () => {
  const fixture = buildBasketFixture(false);
  const result = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d', bars: fixture.bars,
    quote: { bid: 133.6, ask: 133.8, observedAt: 80, maxAge: 10 },
    basket: [
      { instrument: 'A', closes: fixture.basketA },
      { instrument: 'B', closes: fixture.basketB },
    ],
  });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.strategyId, 'quant_statistical_arbitrage');
    assert.equal(result.reason, 'stat_arb_spread_neutral');
  }
});

test('STRATEGY-045 returns INSUFFICIENT_DATA for missing basket, missing histories, and missing bars', () => {
  const missing = detectStatisticalArbitrage({ instrument: 'TARGET', timeframe: '1d', basket: [] });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  if (missing.status === 'INSUFFICIENT_DATA') {
    assert.equal(missing.strategyId, 'quant_statistical_arbitrage');
    assert.equal(missing.reason, 'missing_basket');
    assert.deepEqual(missing.missingData, ['multi_asset_basket']);
  }

  const noHistories = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d', basket: [{ instrument: 'A' }, { instrument: 'B' }],
  });
  assert.equal(noHistories.status, 'INSUFFICIENT_DATA');
  if (noHistories.status === 'INSUFFICIENT_DATA') {
    assert.equal(noHistories.reason, 'missing_basket_price_histories');
    assert.deepEqual(noHistories.missingData, ['basket_price_histories']);
  }

  const fixture = buildBasketFixture(true);
  const noBars = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d',
    basket: [{ instrument: 'A', closes: fixture.basketA }, { instrument: 'B', closes: fixture.basketB }],
  });
  assert.equal(noBars.status, 'INSUFFICIENT_DATA');
  if (noBars.status === 'INSUFFICIENT_DATA') {
    assert.equal(noBars.reason, 'missing_instrument_bars');
    assert.deepEqual(noBars.missingData, ['bars']);
  }
});

test('STRATEGY-045 rejects malformed basket histories and malformed bars', () => {
  const fixture = buildBasketFixture(true);
  const badCloses = [...fixture.basketA];
  badCloses[4] = Number.NaN;
  const malformedBasket = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d', bars: fixture.bars,
    basket: [{ instrument: 'A', closes: badCloses }, { instrument: 'B', closes: fixture.basketB }],
  });
  assert.equal(malformedBasket.status, 'INSUFFICIENT_DATA');
  if (malformedBasket.status === 'INSUFFICIENT_DATA') {
    assert.equal(malformedBasket.reason, 'missing_basket_price_histories');
  }

  const badBars = fixture.bars.map((bar, index) => index === 3 ? { ...bar, high: bar.low - 1 } : bar);
  const malformedBars = detectStatisticalArbitrage({
    instrument: 'TARGET', timeframe: '1d', bars: badBars,
    basket: [{ instrument: 'A', closes: fixture.basketA }, { instrument: 'B', closes: fixture.basketB }],
  });
  assert.equal(malformedBars.status, 'INSUFFICIENT_DATA');
  if (malformedBars.status === 'INSUFFICIENT_DATA') assert.equal(malformedBars.reason, 'malformed_market_data');
});
