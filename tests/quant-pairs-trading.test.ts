import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQuantPairsTrading } from '../core/trading/strategies/quant-pairs-trading.ts';

const bars = (closes: number[]) => closes.map((close, index) => ({ timestamp: index + 1, high: close + 1, low: close - 1, close, volume: 1 }));
const input = (closes: number[], pairCloses: number[]) => ({ instrument: 'A', timeframe: '1d', bars: bars(closes), pairCloses, quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 1000, maxAge: 1000 } });

test('STRATEGY-044 signals long at spread z-score <= -2 and carries ATR risk levels', () => {
  const result = detectQuantPairsTrading(input(Array(59).fill(100).concat(90), Array(60).fill(100)), 1000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.ok(result.evidence.zscore <= -2);
  assert.ok(result.stop < result.entry && result.target > result.entry);
});

test('STRATEGY-044 declines absent pair series and fewer than 60 aligned bars', () => {
  const missing = detectQuantPairsTrading({ ...input(Array(60).fill(100), []), pairCloses: undefined }, 1000);
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.reason, 'missing_pair_series');
  const short = detectQuantPairsTrading(input(Array(59).fill(100), Array(59).fill(100)), 1000);
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
});

test('STRATEGY-044 declines stale quote and neutral spread', () => {
  const staleInput = input(Array(60).fill(100), Array(60).fill(100));
  assert.equal(detectQuantPairsTrading({ ...staleInput, quote: { ...staleInput.quote, observedAt: -1 } }, 1000).status, 'INSUFFICIENT_DATA');
  const neutral = detectQuantPairsTrading(staleInput, 1000);
  assert.equal(neutral.status, 'NO_SIGNAL');
  assert.equal(neutral.reason, 'pairs_neutral');
});
