import test from 'node:test';
import assert from 'node:assert/strict';
import { createRobinhoodReadAdapter } from '../src/robinhood-adapter.ts';

const quote = {
  accountId: 'account-redacted',
  observedAt: 1_000,
  equityUsd: 125.5,
  buyingPowerUsd: 40,
  positions: [{ symbol: 'SPY', quantity: 0.25, marketValueUsd: 125.5 }],
};

const options = {
  now: () => 1_100,
  maxAgeMs: 500,
  expectedAccountId: 'account-redacted',
  accountBindingId: 'stratagem.primary',
};
test('exposes normalized read-only Robinhood account data through the provider port', async () => {
  const adapter = createRobinhoodReadAdapter({ getSnapshot: async () => quote }, options);
  assert.deepEqual(await adapter.getSnapshot(), {
    accountBindingId: 'stratagem.primary',
    observedAt: 1_000,
    equityUsd: 125.5,
    buyingPowerUsd: 40,
    positions: [{ symbol: 'SPY', quantity: 0.25, marketValueUsd: 125.5 }],
    stale: false,
  });
  assert.equal('placeOrder' in adapter, false);
});

test('rejects an unapproved account binding without revealing the account identifier', async () => {
  const otherAccount = { ...quote, accountId: 'different-private-account' };
  const adapter = createRobinhoodReadAdapter({ getSnapshot: async () => otherAccount }, options);
  await assert.rejects(adapter.getSnapshot(), (error: Error) => {
    assert.match(error.message, /account binding mismatch/);
    assert.equal(error.message.includes('different-private-account'), false);
    return true;
  });
});
test('rejects stale account snapshots rather than treating them as current', async () => {
  const adapter = createRobinhoodReadAdapter({ getSnapshot: async () => quote }, { ...options, now: () => 2_000 });
  await assert.rejects(adapter.getSnapshot(), /stale Robinhood snapshot/);
});

test('fails closed on malformed position rows and invalid adapter clock values', async () => {
  const malformedPosition = createRobinhoodReadAdapter(
    { getSnapshot: async () => ({ ...quote, positions: [null as never] }) }, options,
  );
  await assert.rejects(malformedPosition.getSnapshot(), /invalid account snapshot/);

  const malformedSymbol = createRobinhoodReadAdapter(
    { getSnapshot: async () => ({ ...quote, positions: [{ ...quote.positions[0], symbol: 7 as never }] }) }, options,
  );
  await assert.rejects(malformedSymbol.getSnapshot(), /invalid account snapshot/);

  const invalidClock = createRobinhoodReadAdapter({ getSnapshot: async () => quote }, { ...options, now: () => Number.NaN });
  await assert.rejects(invalidClock.getSnapshot(), /invalid observation time/);
});

test('rejects malformed or future-dated account snapshots', async () => {
  const future = createRobinhoodReadAdapter({ getSnapshot: async () => ({ ...quote, observedAt: 2_000 }) }, { ...options, now: () => 1_000 });
  await assert.rejects(future.getSnapshot(), /invalid observation time/);
  const malformed = createRobinhoodReadAdapter({ getSnapshot: async () => ({ ...quote, equityUsd: Number.NaN }) }, options);
  await assert.rejects(malformed.getSnapshot(), /invalid account snapshot/);
});

test('rejects negative, NaN, or infinite position quantities', async () => {
  for (const quantity of [-0.25, Number.NaN, Number.POSITIVE_INFINITY]) {
    const adapter = createRobinhoodReadAdapter(
      { getSnapshot: async () => ({ ...quote, positions: [{ ...quote.positions[0], quantity }] }) }, options,
    );
    await assert.rejects(adapter.getSnapshot(), /invalid account snapshot/);
  }
});
