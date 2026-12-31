import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRsiDivergenceMeanReversion } from '../core/trading/strategies/rsi-divergence-mean-reversion.ts';

const bars = (lastClose: number) => Array.from({ length: 60 }, (_, i) => {
  const close = i === 50 ? 105 : i === 55 ? 100 : i === 59 ? lastClose : 110;
  return { timestamp: i, high: close + 1, low: close - 1, close, volume: 1 };
});
const input = (closes: readonly ReturnType<typeof bars>[number][]) => ({ instrument: 'TEST', timeframe: '1d', bars: closes, quote: { bid: 99, ask: 101, observedAt: 100, maxAge: 10 } });

test('STRATEGY-075 detects the three-point bullish price/RSI divergence and ATR levels', () => {
  const result = detectRsiDivergenceMeanReversion(input(bars(99)), 105);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mr_rsi_div');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-075.md');
  assert.equal(result.stop, result.entry - result.evidence.atr14);
  assert.equal(result.target, result.entry + result.evidence.atr14 * 1.8);
  assert.equal(result.evidence.proxy, '3_point');
});

test('STRATEGY-075 requires a quote and 60 bars', () => {
  const result = detectRsiDivergenceMeanReversion({ ...input(bars(99)), bars: bars(99).slice(0, 59) }, 105);
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'required_bars');
});

test('STRATEGY-075 declines when no three-point divergence exists', () => {
  const flat = bars(100).map((bar, index) => ({ ...bar, timestamp: index, high: 101, low: 99, close: 100 }));
  const result = detectRsiDivergenceMeanReversion({ ...input(flat), quote: { bid: 99, ask: 101, observedAt: 100, maxAge: 10 } }, 105);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'no_divergence');
});

test('STRATEGY-075 reports missing quote and malformed bars as INSUFFICIENT_DATA', () => {
  const missingQuote = detectRsiDivergenceMeanReversion({ ...input(bars(99)), quote: undefined }, 105);
  assert.equal(missingQuote.status, 'INSUFFICIENT_DATA');
  if (missingQuote.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingQuote.strategyId, 'strat_mr_rsi_div');
    assert.equal(missingQuote.strategyVersion, '1.0.0');
    assert.equal(missingQuote.reason, 'missing_quote');
  }
  const malformed = bars(99);
  malformed[10] = { ...malformed[10]!, high: 50, low: 100 };
  const malformedResult = detectRsiDivergenceMeanReversion(input(malformed), 105);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
});
