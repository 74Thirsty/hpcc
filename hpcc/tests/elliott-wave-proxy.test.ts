import test from 'node:test';
import assert from 'node:assert/strict';
import { detectElliottWaveProxy, type ElliottWaveInput } from '../core/trading/strategies/elliott-wave-proxy.ts';

function makeInput(closes: number[]): ElliottWaveInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 1_000, maxAge: 10_000 },
  };
}

// Alternating local extrema deliberately satisfy the source's five-swing proxy.
const swingCloses = Array.from({ length: 120 }, (_, index) => {
  const pattern = [100, 102, 104, 101, 99, 101, 105, 102, 98, 101, 106, 103];
  return pattern[index % pattern.length];
});

test('STRATEGY-004 emits a transparent heuristic proxy signal with ATR levels after five swings', () => {
  const result = detectElliottWaveProxy(makeInput(swingCloses), 5_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_elliott_wave_analysis');
  assert.equal(result.evidence.heuristic, true);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-004.md');
  assert.ok(result.stop < result.entry && result.target > result.entry);
});

test('STRATEGY-004 requests wave-label data instead of pretending a validated Elliott count exists', () => {
  const flat = detectElliottWaveProxy(makeInput(Array(120).fill(100)), 5_000);
  assert.equal(flat.status, 'INSUFFICIENT_DATA');
  if (flat.status === 'INSUFFICIENT_DATA') assert.equal(flat.reason, 'validated_elliott_wave_labeler');
});

test('STRATEGY-004 distinguishes insufficient history and inapplicable timeframe', () => {
  assert.equal(detectElliottWaveProxy(makeInput(swingCloses.slice(0, 119)), 5_000).status, 'INSUFFICIENT_DATA');
  assert.equal(detectElliottWaveProxy({ ...makeInput(swingCloses), timeframe: '1m' }, 5_000).status, 'INAPPLICABLE');
});
