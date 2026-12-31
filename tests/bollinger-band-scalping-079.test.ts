import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBollingerBandScalping } from '../core/trading/strategies/bollinger-band-scalping-079.ts';

const input = (last: number) => ({ instrument: 'TEST', timeframe: '5m', quote: { bid: 99, ask: 101, observedAt: 100, maxAge: 10 }, bars: Array.from({ length: 50 }, (_, i) => ({ timestamp: i, high: 102, low: 98, close: i === 49 ? last : 100 + Math.sin(i * 1.7), volume: 1 })) });

test('STRATEGY-079 goes long at/below lower band and caps target at nearer midline', () => {
  const result = detectBollingerBandScalping(input(90), 105);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_scalp_bbands');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.target, Math.min(result.evidence.mid, result.entry + result.evidence.atr14));
  assert.equal(result.strength, 0.5);
  assert.equal(result.expectedHoldingPeriod, '5-60m');
});

test('STRATEGY-079 returns no-band-extreme inside bands', () => {
  const result = detectBollingerBandScalping(input(100), 105);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'no_band_extreme');
});
