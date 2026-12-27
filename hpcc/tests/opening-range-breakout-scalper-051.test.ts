import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectOpeningRangeBreakoutScalper } from '../core/trading/strategies/opening-range-breakout-scalper-051.ts';

test('STRATEGY-051 signals a close above the timestamped opening range with source stop and target', () => {
  const bars = [
    { timestamp: '2025-01-01T09:30:00Z', high: 101, low: 99, close: 100, volume: 10 },
    { timestamp: '2025-01-01T09:40:00Z', high: 102, low: 98, close: 100, volume: 10 },
    ...Array.from({ length: 14 }, (_, i) => ({ timestamp: `2025-01-01T10:${String(i).padStart(2, '0')}:00Z`, high: 101, low: 99, close: 100, volume: 10 })),
    { timestamp: '2025-01-01T10:15:00Z', high: 104, low: 100, close: 103, volume: 30 },
  ];
  const result = detectOpeningRangeBreakoutScalper({ instrument: 'X', timeframe: '1m', bars, openingRangeMinutes: 15, quote: { bid: 102.9, ask: 103.1, spread: 0.2 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 103.1);
  assert.equal(result.stop, 100.6);
  assert.equal(result.target, 106.3);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-051.md');
});
