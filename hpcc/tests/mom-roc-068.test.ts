import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMomRoc } from '../core/trading/strategies/mom-roc-068.ts';

const barsFromCloses = (closes: readonly number[]) =>
  closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
const makeInput = (closes: readonly number[]) => ({
  instrument: 'TEST', timeframe: '1h', bars: barsFromCloses(closes),
  quote: { bid: 102.9, ask: 103.1, observedAt: 60, maxAge: 10 },
});

test('STRATEGY-068 signals LONG when ROC(12) is positive and accelerating', () => {
  const closes = [...Array(48).fill(100), ...Array(11).fill(102), 103];
  const result = detectMomRoc(makeInput(closes), 65);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_mom_roc');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 103);
  assert.equal(result.strength, 0.5);
  assert.ok(Math.abs(Number(result.evidence.roc12) - 3) < 1e-9);
  assert.ok(Math.abs(Number(result.evidence.prev) - 2) < 1e-9);
  const atr14 = Number(result.evidence.atr14);
  assert.ok(Math.abs(result.stop - (result.entry - atr14 * 1.1)) < 1e-9);
  assert.ok(Math.abs(result.target - (result.entry + atr14 * 2.0)) < 1e-9);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-068.md');
});

test('STRATEGY-068 declines flat/insufficient data and malformed bars', () => {
  const flat = detectMomRoc(makeInput(Array(60).fill(100)), 65);
  assert.equal(flat.status, 'NO_SIGNAL');
  if (flat.status === 'NO_SIGNAL') assert.equal(flat.reason, 'no_roc_momentum');
  const insufficient = detectMomRoc(makeInput(Array(59).fill(100)), 65);
  assert.equal(insufficient.status, 'INSUFFICIENT_DATA');
  if (insufficient.status === 'INSUFFICIENT_DATA') assert.ok(insufficient.missingData?.includes('bars'));
  const malformed = makeInput(Array(60).fill(100));
  malformed.bars[2] = { ...malformed.bars[2]!, high: 50, low: 100 };
  const malformedResult = detectMomRoc(malformed, 65);
  assert.equal(malformedResult.status, 'INSUFFICIENT_DATA');
  if (malformedResult.status === 'INSUFFICIENT_DATA') assert.equal(malformedResult.reason, 'malformed_market_data');
});
