import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingRelativeStrengthRotation } from '../core/trading/strategies/swing-relative-strength-rotation.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-relative-strength-rotation.ts';

const makeBars = (closes: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
  }));

const instrumentCloses = [...Array(40).fill(100), ...Array.from({ length: 20 }, (_, index) => 100 + (index + 1) * 1.5)];
const benchmarkCloses = [...Array(40).fill(100), ...Array.from({ length: 20 }, (_, index) => 100 + (index + 1) * 0.25)];
const quote = { bid: 130, ask: 131, observedAt: 100, maxAge: 50 };

test('STRATEGY-099 emits LONG on positive 20-bar relative strength versus benchmark', () => {
  const result = detectSwingRelativeStrengthRotation(
    {
      instrument: 'TEST',
      timeframe: '1d',
      bars: makeBars(instrumentCloses),
      benchmarkBars: makeBars(benchmarkCloses),
      quote,
    },
    110,
  );
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_relative_strength_rotation');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 131);
  assert.equal(result.strength, 1);
  assert.equal(result.expectedHoldingPeriod, '3-15d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-099.md');
  assert.ok(Math.abs(Number(result.evidence.rs) - 0.3) < 1e-12);
  assert.ok(Math.abs(Number(result.evidence.rb) - 0.05) < 1e-12);
  assert.ok(Math.abs(Number(result.evidence.diff) - 0.25) < 1e-12);
  const atr = Number(result.evidence.atr14);
  assert.ok(atr > 0);
  assert.ok(Math.abs(result.stop - (131 - atr * 1.2)) < 1e-9);
  assert.ok(Math.abs(result.target - (131 + atr * 2.2)) < 1e-9);
});

test('STRATEGY-099 declines without relative strength and handles missing/malformed benchmark', () => {
  const equal = detectSwingRelativeStrengthRotation(
    {
      instrument: 'TEST',
      timeframe: '1d',
      bars: makeBars(instrumentCloses),
      benchmarkBars: makeBars(instrumentCloses),
      quote,
    },
    110,
  );
  assert.equal(equal.status, 'NO_SIGNAL');
  assert.equal(equal.reason, 'insufficient_relative_strength');
  assert.equal(equal.evidence?.diff, 0);

  const missingBenchmark = detectSwingRelativeStrengthRotation(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(instrumentCloses), quote },
    110,
  );
  assert.equal(missingBenchmark.status, 'INSUFFICIENT_DATA');
  assert.equal(missingBenchmark.reason, 'missing_benchmark');
  assert.deepEqual(missingBenchmark.missingData, ['benchmarkBars']);

  const shortBenchmark = detectSwingRelativeStrengthRotation(
    {
      instrument: 'TEST',
      timeframe: '1d',
      bars: makeBars(instrumentCloses),
      benchmarkBars: makeBars(benchmarkCloses.slice(0, 19)),
      quote,
    },
    110,
  );
  assert.equal(shortBenchmark.status, 'INSUFFICIENT_DATA');
  assert.equal(shortBenchmark.reason, 'missing_benchmark');
  assert.deepEqual(shortBenchmark.missingData, ['benchmarkBars']);

  const malformedBenchmark = makeBars(benchmarkCloses);
  malformedBenchmark[5] = { ...malformedBenchmark[5], high: 90, low: 100 };
  const malformed = detectSwingRelativeStrengthRotation(
    {
      instrument: 'TEST',
      timeframe: '1d',
      bars: makeBars(instrumentCloses),
      benchmarkBars: malformedBenchmark,
      quote,
    },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');
  assert.deepEqual(malformed.missingData, ['benchmarkBars']);

  const shortMain = detectSwingRelativeStrengthRotation(
    {
      instrument: 'TEST',
      timeframe: '1d',
      bars: makeBars(instrumentCloses.slice(0, 59)),
      benchmarkBars: makeBars(benchmarkCloses),
      quote,
    },
    110,
  );
  assert.equal(shortMain.status, 'INSUFFICIENT_DATA');
  assert.equal(shortMain.reason, 'insufficient_bars');
  assert.deepEqual(shortMain.missingData, ['bars']);
});
