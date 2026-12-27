import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomentumContinuationScalper } from '../core/trading/strategies/momentum-continuation-scalper-050.ts';

test('STRATEGY-050 emits a long continuation only when price and EMAs align', () => {
  const bars = Array.from({ length: 30 }, (_, i) => {
    const close = 100 + i;
    return { high: close + 1, low: close - 1, close, volume: i === 29 ? 200 : 100 };
  });
  const result = detectMomentumContinuationScalper({ bars, instrument: 'TEST', timeframe: '1m', quoteQuality: { ask: 130, bid: 129 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'scalp_momentum_continuation');
  assert.equal(result.signal_direction, 'LONG');
  assert.equal(result.proposed_entry, 130);
  assert.ok(result.stop_or_invalidation < result.proposed_entry);
  assert.ok(result.target > result.proposed_entry);
});

test('STRATEGY-050 returns source-defined no-alignment reason', () => {
  const bars = Array.from({ length: 30 }, () => ({ high: 101, low: 99, close: 100, volume: 100 }));
  const result = detectMomentumContinuationScalper({ bars, instrument: 'TEST', timeframe: '1m', quoteQuality: {} });
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'no_momentum_alignment');
});
