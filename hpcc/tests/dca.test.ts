import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDcaFill, closeDcaPosition, detectDca, summarizeDcaPosition,
  validateDcaPlan, type DcaInput, type DcaPlan,
} from '../core/trading/strategies/dca.ts';

const plan: DcaPlan = {
  scheduleIntervalMs: 86_400_000,
  amountPerEntry: 1_000,
  maxEntries: 4,
  startAt: 1_000,
  takeProfitPct: 0.1,
  stopLossPct: 0.05,
};

const makeInput = (length: number, overrides: Partial<DcaInput> = {}): DcaInput => ({
  instrument: 'TEST', timeframe: '1d',
  bars: Array.from({ length }, (_, i) => ({ timestamp: i, high: 101, low: 99, close: 100, volume: 10 })),
  quote: { bid: 99.9, ask: 100.1, observedAt: 1_000, maxAge: 60_000 },
  ...overrides,
});

test('STRATEGY-003 requires an explicit DCA schedule policy before emitting an order', () => {
  const result = detectDca(makeInput(10), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.strategyId, 'adv_dca');
  if (result.status === 'NO_SIGNAL') {
    assert.equal(result.reason, 'dca_schedule_policy_required');
    assert.deepEqual(result.missingRequirements, ['dca_schedule_policy']);
  }
});

test('STRATEGY-003 emits a scheduled buy entry with position-sizing quantity', () => {
  const result = detectDca(makeInput(10, { plan }), 5_000);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'adv_dca');
  assert.equal(result.action, 'BUY');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.reason, 'dca_scheduled_entry');
  assert.equal(result.entry, 100);
  assert.ok(Math.abs(result.quantity - 10) < 1e-9);
  assert.equal(result.notional, 1_000);
  assert.ok(result.stop < result.entry && result.target > result.entry);
});

test('STRATEGY-003 waits for the next scheduled entry inside the interval', () => {
  const position = { entries: [{ timestamp: 4_000, price: 100, quantity: 10 }] };
  const result = detectDca(makeInput(10, { plan, position }), 5_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'dca_schedule_wait');
});

test('STRATEGY-003 stops scheduling entries at maxEntries', () => {
  const entries = Array.from({ length: 4 }, (_, index) => ({ timestamp: 1_000 + index * 100, price: 100, quantity: 10 }));
  const result = detectDca(makeInput(10, { plan, position: { entries } }), 50_000);
  assert.equal(result.status, 'NO_SIGNAL');
  if (result.status === 'NO_SIGNAL') assert.equal(result.reason, 'dca_max_entries_reached');
});

test('STRATEGY-003 manages open positions with take-profit and stop-loss exits', () => {
  const position = { entries: [{ timestamp: 1_000, price: 100, quantity: 10 }] };
  const takeProfit = detectDca(makeInput(10, {
    plan, position, quote: { bid: 110.1, ask: 110.3, observedAt: 1_000, maxAge: 60_000 },
  }), 5_000);
  assert.equal(takeProfit.status, 'SIGNAL');
  if (takeProfit.status === 'SIGNAL') {
    assert.equal(takeProfit.action, 'SELL');
    assert.equal(takeProfit.direction, 'FLAT');
    assert.equal(takeProfit.reason, 'dca_take_profit');
  }
  const stopLoss = detectDca(makeInput(10, {
    plan, position, quote: { bid: 94.7, ask: 94.9, observedAt: 1_000, maxAge: 60_000 },
  }), 5_000);
  assert.equal(stopLoss.status, 'SIGNAL');
  if (stopLoss.status === 'SIGNAL') {
    assert.equal(stopLoss.action, 'SELL');
    assert.equal(stopLoss.reason, 'dca_stop_loss');
  }
});

test('STRATEGY-003 position helpers update weighted average and realized PnL', () => {
  let position = applyDcaFill(undefined, { timestamp: 1_000, price: 100, quantity: 1 });
  position = applyDcaFill(position, { timestamp: 2_000, price: 110, quantity: 1 });
  const summary = summarizeDcaPosition(position, plan, 110, 3_000);
  assert.equal(summary.entries, 2);
  assert.equal(summary.totalQuantity, 2);
  assert.equal(summary.averageEntry, 105);
  assert.equal(summary.invested, 210);
  assert.equal(summary.unrealizedPnlPct, (110 - 105) / 105);
  const closed = closeDcaPosition(position, 110);
  assert.equal(closed.quantity, 2);
  assert.equal(closed.realizedPnl, 10);
});

test('STRATEGY-003 validates plan parameters and reports bad market data', () => {
  assert.deepEqual(validateDcaPlan(plan), []);
  assert.ok(validateDcaPlan({ ...plan, maxEntries: 0 }).includes('maxEntries'));
  assert.ok(validateDcaPlan({ ...plan, takeProfitPct: 1.5 }).includes('takeProfitPct'));
  const result = detectDca(makeInput(9), 5_000);
  assert.equal(result.status, 'INSUFFICIENT_DATA');
  if (result.status === 'INSUFFICIENT_DATA') assert.equal(result.reason, 'required_bars');
  const malformed = makeInput(10, { quote: { bid: 2, ask: 1, observedAt: 1_000, maxAge: 60_000 } });
  assert.equal(detectDca(malformed, 5_000).status, 'INSUFFICIENT_DATA');
});
