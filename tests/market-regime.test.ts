import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMarketRegime } from '../core/trading/market-regime.ts';

const bars = (closes: number[]) => closes.map((close, index) => ({ timestamp: new Date(Date.now() - (closes.length - index) * 60_000).toISOString(), open: close - 0.2, high: close + 0.5, low: close - 0.5, close, volume: 100 }));

test('market regime requires history and classifies source-defined SMA trend and volatility', () => {
  assert.equal(detectMarketRegime(bars([1, 2, 3]), { shortPeriod: 2, longPeriod: 4 }).regime, 'INSUFFICIENT_DATA');
  const rising = detectMarketRegime(bars(Array.from({ length: 55 }, (_, index) => 100 + index)), { shortPeriod: 20, longPeriod: 50 });
  assert.equal(rising.regime, 'TRENDING_UP');
  assert.equal(rising.volatilityRegime, 'LOW_VOLATILITY');
});

test('market regime rejects duplicated, unordered and invalid price bars', () => {
  const valid = bars(Array.from({ length: 55 }, (_, index) => 100 + index));
  assert.equal(detectMarketRegime([valid[0], valid[0], ...valid.slice(2)]).regime, 'INVALID_DATA');
  assert.equal(detectMarketRegime([...valid].reverse()).regime, 'INVALID_DATA');
  assert.equal(detectMarketRegime([{ ...valid[0], high: valid[0].close - 1 }, ...valid.slice(1)]).regime, 'INVALID_DATA');
});
