import test from 'node:test';
import assert from 'node:assert/strict';
import { detectAdaptiveMovingAverages, type AdaptiveInput } from '../core/trading/strategies/adaptive-moving-averages.ts';

function barsFor(closes: number[]) {
  return closes.map((close, index) => ({ timestamp: index * 60_000, high: close + 1, low: close - 1, close, volume: 100 }));
}
function input(closes: number[]): AdaptiveInput {
  return {
    instrument: 'TEST', timeframe: '1d', bars: barsFor(closes),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: Date.now(), maxAge: 60_000 },
  };
}

test('STRATEGY-001 emits a deterministic long KAMA trend signal with ATR stop and target', () => {
  const result = detectAdaptiveMovingAverages(input(Array.from({ length: 60 }, (_, i) => 100 + i)));
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_adaptive_moving_averages');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 159);
  assert.ok(result.stop < result.entry && result.target > result.entry);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-001.md');
  assert.equal(result.assetApplicability, 'UNVERIFIED');
});

test('STRATEGY-001 reports insufficient history instead of a false no-signal', () => {
  const result = detectAdaptiveMovingAverages(input(Array.from({ length: 59 }, (_, i) => 100 + i)));
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'required_bars');
});

test('STRATEGY-001 distinguishes an absent alignment from unavailable data', () => {
  const result = detectAdaptiveMovingAverages(input(Array.from({ length: 60 }, () => 100)));
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'no_kama_alignment');
});

test('STRATEGY-001 rejects unsupported timeframe as inapplicable', () => {
  const request = input(Array.from({ length: 60 }, (_, i) => 100 + i));
  const result = detectAdaptiveMovingAverages({ ...request, timeframe: '1w' });
  assert.equal(result.status, 'INAPPLICABLE');
  if (result.status === 'INAPPLICABLE') assert.equal(result.reason, 'unsupported_timeframe');
});

test('STRATEGY-001 reports stale quotes and malformed bars', () => {
  const request = input(Array.from({ length: 60 }, (_, i) => 100 + i));
  assert.equal(detectAdaptiveMovingAverages({ ...request, quote: { ...request.quote, observedAt: 0, maxAge: 0 } }).status, 'INSUFFICIENT_DATA');
  const malformed = { ...request, bars: [...request.bars.slice(0, -1), { ...request.bars.at(-1)!, high: 0 }] };
  const result = detectAdaptiveMovingAverages(malformed);
  assert.equal(result.status, 'INSUFFICIENT_DATA');
});
