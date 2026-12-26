import test from 'node:test';
import assert from 'node:assert/strict';
import { detectGridTrading, type GridInput } from '../core/trading/strategies/grid-trading.ts';

function input(closes: number[]): GridInput {
  return {
    instrument: 'TEST', timeframe: '1d',
    bars: closes.map((close, index) => ({ timestamp: index, high: close + 0.1, low: close - 0.1, close, volume: 100 })),
    quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: 5_000, maxAge: 10_000 },
  };
}

test('STRATEGY-006 identifies a ranging grid setup but does not pretend a grid manager exists', () => {
  const result = detectGridTrading(input(Array(30).fill(100)), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.reason, 'grid_setup_requires_execution_manager');
    assert.equal(result.evidence?.bandwidth, 0);
  }
});

test('STRATEGY-006 rejects a trending market above the source bandwidth threshold', () => {
  const result = detectGridTrading(input(Array.from({ length: 30 }, (_, i) => 100 + i * 0.5)), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'too_trending_for_grid');
});

test('STRATEGY-006 reports insufficient or inapplicable input explicitly', () => {
  assert.equal(detectGridTrading(input(Array(29).fill(100)), 5_000).status, 'INSUFFICIENT_DATA');
  assert.equal(detectGridTrading({ ...input(Array(30).fill(100)), timeframe: '1w' }, 5_000).status, 'INAPPLICABLE');
});
