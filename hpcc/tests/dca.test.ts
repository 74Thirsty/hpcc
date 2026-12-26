import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDca, type DcaInput } from '../core/trading/strategies/dca.ts';

const makeInput = (length: number): DcaInput => ({
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 10 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: Date.now(), maxAge: 60_000 },
});

test('STRATEGY-003 preserves DCA as a schedule policy, never fabricating a directional signal', () => {
  const result = detectDca(makeInput(10));
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'adv_dca');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.reason, 'dca_is_schedule_policy_not_price_signal');
    assert.deepEqual(result.missingRequirements, ['dca_schedule_policy', 'owner_authorization']);
  }
});

test('STRATEGY-003 reports insufficient data when fewer than ten bars are provided', () => {
  const result = detectDca(makeInput(9));
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'required_bars');
});

test('STRATEGY-003 rejects malformed quote and market data', () => {
  const valid = makeInput(10);
  const result = detectDca({ ...valid, quote: { ...valid.quote, ask: 1, bid: 2 } });
  assert.equal(result.status, 'INSUFFICIENT_DATA');
});
