import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyElliottWaves, detectElliottWaveAnalysis, identifyElliottSwings,
  type ElliottSwing, type ElliottWaveInput,
} from '../core/trading/strategies/elliott-wave-proxy.ts';

function makeInput(closes: number[]): ElliottWaveInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 1_000, maxAge: 10_000 },
  };
}

// Piecewise-linear closes with one valid five-wave up impulse (L at 10 through H at 72).
function impulseCloses(): number[] {
  const waypoints: Array<[number, number]> = [
    [0, 102], [5, 104], [10, 100], [20, 110], [30, 105], [45, 125],
    [58, 116], [72, 130], [88, 120], [100, 125], [112, 115], [119, 118],
  ];
  const closes = new Array<number>(120).fill(0);
  for (let segment = 0; segment < waypoints.length - 1; segment += 1) {
    const [startIndex, startPrice] = waypoints[segment];
    const [endIndex, endPrice] = waypoints[segment + 1];
    for (let index = startIndex; index < endIndex; index += 1) {
      closes[index] = startPrice + ((endPrice - startPrice) * (index - startIndex)) / (endIndex - startIndex);
    }
  }
  closes[119] = waypoints.at(-1)![1];
  return closes;
}

test('STRATEGY-004 identifies alternating swings and classifies a valid five-wave impulse', () => {
  const closes = impulseCloses();
  const swings = identifyElliottSwings(closes, 2);
  for (let index = 1; index < swings.length; index += 1) {
    assert.notEqual(swings[index].type, swings[index - 1].type);
  }
  const patterns = classifyElliottWaves(swings);
  const impulse = patterns.find((pattern) => pattern.kind === 'IMPULSE');
  assert.ok(impulse);
  assert.equal(impulse.direction, 'LONG');
  assert.deepEqual(impulse.waves.map((wave) => wave.label), ['1', '2', '3', '4', '5']);
  assert.equal(impulse.validation.valid, true);
  assert.ok(impulse.validation.checks.filter((check) => !check.name.startsWith('fib_')).every((check) => check.passed));
  assert.ok(impulse.validation.fibonacciConformance > 0);
});

test('STRATEGY-004 emits a validated impulse signal with ATR risk levels', () => {
  const result = detectElliottWaveAnalysis(makeInput(impulseCloses()), 5_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_elliott_wave_analysis');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.evidence.heuristic, false);
  assert.equal(result.evidence.pattern.kind, 'IMPULSE');
  assert.equal(result.evidence.pattern.validation.valid, true);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-004.md');
  assert.ok(result.stop < result.entry && result.target > result.entry);
});

test('STRATEGY-004 classifies corrective ABC structures without fabricating an impulse', () => {
  const swings: ElliottSwing[] = [
    { index: 0, price: 130, type: 'H' }, { index: 10, price: 120, type: 'L' },
    { index: 20, price: 125, type: 'H' }, { index: 30, price: 115, type: 'L' },
  ];
  const patterns = classifyElliottWaves(swings);
  assert.equal(patterns.length, 1);
  assert.equal(patterns[0].kind, 'CORRECTIVE');
  assert.deepEqual(patterns[0].waves.map((wave) => wave.label), ['A', 'B', 'C']);
  assert.equal(patterns[0].validation.valid, true);
});

test('STRATEGY-004 rejects wave structures that break Elliott rules', () => {
  // Wave 4 overlaps wave 1 territory (116 is below the wave 1 high of 120).
  const swings: ElliottSwing[] = [
    { index: 0, price: 100, type: 'L' }, { index: 10, price: 120, type: 'H' },
    { index: 20, price: 110, type: 'L' }, { index: 30, price: 140, type: 'H' },
    { index: 40, price: 116, type: 'L' }, { index: 50, price: 145, type: 'H' },
  ];
  const impulses = classifyElliottWaves(swings).filter((pattern) => pattern.kind === 'IMPULSE');
  assert.equal(impulses.length, 0);
});

test('STRATEGY-004 reports insufficient swings, short history, stale quote and unsupported timeframe', () => {
  const flat = detectElliottWaveAnalysis(makeInput(Array(120).fill(100)), 5_000);
  assert.equal(flat.status, 'INSUFFICIENT_DATA');
  if (flat.status === 'INSUFFICIENT_DATA') assert.equal(flat.reason, 'insufficient_swings');
  assert.equal(detectElliottWaveAnalysis(makeInput(impulseCloses().slice(0, 119)), 5_000).status, 'INSUFFICIENT_DATA');
  assert.equal(detectElliottWaveAnalysis({ ...makeInput(impulseCloses()), timeframe: '1m' }, 5_000).status, 'INAPPLICABLE');
  const stale = makeInput(impulseCloses());
  assert.equal(detectElliottWaveAnalysis({ ...stale, quote: { ...stale.quote, observedAt: 1 } }, 20_000).status, 'INSUFFICIENT_DATA');
});
