import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStatisticalSpreadReversion } from '../core/trading/strategies/statistical-spread-reversion.ts';

const quote = { bid: 92, ask: 94, observedAt: 100, maxAge: 100 };
const bars = (last: number) => Array.from({ length: 80 }, (_, i) => {
  const close = i < 79 ? 100 + i * 0.1 : last;
  return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 };
});

test('STRATEGY-076 signals LONG on a negative 20-period z-score of 40-bar regression residuals', () => {
  const result = detectStatisticalSpreadReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(104), quote }, 100);
  assert.equal(result.status, 'SIGNAL');
  if (result.status === 'SIGNAL') {
    assert.equal(result.strategyId, 'strat_mr_stat_spread');
    assert.equal(result.strategyVersion, '1.0.0');
    assert.equal(result.direction, 'LONG');
    assert.ok(result.evidence.zscore <= -1.5);
    assert.equal(result.stop, result.entry - result.evidence.atr14);
    assert.equal(result.target, result.entry + result.evidence.atr14 * 1.5);
  }
});

test('STRATEGY-076 declines a neutral residual z-score', () => {
  const neutral = Array.from({ length: 80 }, (_, i) => { const close = 100; return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 }; });
  const result = detectStatisticalSpreadReversion({ instrument: 'TEST', timeframe: '1d', bars: neutral, quote }, 100);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'stat_spread_neutral');
});

test('STRATEGY-076 reports missing quote, insufficient bars, and malformed bars', () => {
  const missingQuote = detectStatisticalSpreadReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(104), quote: undefined }, 100);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingQuote.strategyId, 'strat_mr_stat_spread');
    assert.equal(missingQuote.strategyVersion, '1.0.0');
    assert.equal(missingQuote.reason, 'missing_quote');
  }
  const insufficient = detectStatisticalSpreadReversion({ instrument: 'TEST', timeframe: '1d', bars: bars(104).slice(0, 79), quote }, 100);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
  const malformedBars = bars(104);
  malformedBars[3] = { ...malformedBars[3]!, high: 50, low: 100 };
  const malformed = detectStatisticalSpreadReversion({ instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote }, 100);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'malformed_market_data');
});
