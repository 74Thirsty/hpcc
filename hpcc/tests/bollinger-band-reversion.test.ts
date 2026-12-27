import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBollingerBandReversion } from '../core/trading/strategies/bollinger-band-reversion.ts';

const input = (lastClose: number) => ({ instrument: 'TEST', timeframe: '1d', quote: { bid: 80, ask: 82, observedAt: 100, maxAge: 10 }, bars: Array.from({ length: 50 }, (_, i) => ({ timestamp: i, high: 102, low: 98, close: i === 49 ? lastClose : 100 + Math.sin(i * 1.7), volume: 1 })) });

test('STRATEGY-070 buys at or below the lower band and targets the nearer midline', () => {
  const result = detectBollingerBandReversion(input(90), 105);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mr_bbands');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 81);
  assert.equal(result.target, Math.min(result.evidence.mid, result.entry + result.evidence.atr14 * 1.5));
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-070.md');
});

test('STRATEGY-070 declines a close inside the Bollinger bands', () => {
  const result = detectBollingerBandReversion(input(100.1), 105);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'not_extended');
});
