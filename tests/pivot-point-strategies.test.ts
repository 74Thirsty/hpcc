import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPivotPointStrategies, type PivotPointInput } from '../core/trading/strategies/pivot-point-strategies.ts';

function makeInput(currentClose: number, bars = 30): PivotPointInput {
  const history = Array.from({ length: bars }, (_, index) => ({
    timestamp: 1_000 + index,
    high: 101,
    low: 99,
    close: 100,
    volume: 100,
  }));
  if (bars >= 2) history[bars - 2] = { timestamp: 1_000 + bars - 2, high: 102, low: 98, close: 100, volume: 100 };
  if (bars >= 1) history[bars - 1] = {
    timestamp: 1_000 + bars - 1,
    high: Math.max(currentClose, 100) + 0.25,
    low: Math.min(currentClose, 100) - 0.25,
    close: currentClose,
    volume: 100,
  };
  return {
    instrument: 'TEST', timeframe: '1d', bars: history,
    quote: { bid: currentClose - 0.1, ask: currentClose + 0.1, observedAt: 5_000, maxAge: 10_000 },
  };
}

test('STRATEGY-008 emits a source-defined long pivot-zone signal with ATR stop and target', () => {
  const result = detectPivotPointStrategies(makeInput(101), 6_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_pivot_point_strategies');
  assert.equal(result.direction, 'LONG');
  assert.ok(result.stop < result.entry && result.target > result.entry);
  assert.equal(result.evidence.pivot, 100);
  assert.equal(result.evidence.r1, 102);
});

test('STRATEGY-008 emits a source-defined short pivot-zone signal', () => {
  const result = detectPivotPointStrategies(makeInput(99), 6_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'SHORT');
  assert.ok(result.stop > result.entry && result.target < result.entry);
});

test('STRATEGY-008 declines a close outside the pivot point zones', () => {
  const result = detectPivotPointStrategies(makeInput(103), 6_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'no_pivot_zone_signal');
});

test('STRATEGY-008 rejects insufficient or non-chronological history and stale quotes', () => {
  assert.equal(detectPivotPointStrategies(makeInput(101, 29), 6_000).status, 'INSUFFICIENT_DATA');
  const duplicate = makeInput(101);
  const bars = duplicate.bars.map((bar) => ({ ...bar }));
  bars[29] = { ...bars[29], timestamp: bars[28].timestamp };
  assert.equal(detectPivotPointStrategies({ ...duplicate, bars }, 6_000).status, 'INSUFFICIENT_DATA');
  const stale = makeInput(101);
  assert.equal(detectPivotPointStrategies({ ...stale, quote: { ...stale.quote, observedAt: 1 } }, 20_000).status, 'INSUFFICIENT_DATA');
});
