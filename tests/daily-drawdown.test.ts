import test from 'node:test';
import assert from 'node:assert/strict';
import { DailyDrawdownController } from '../core/application/daily-drawdown.ts';
import type { StateRecord, StateWrite } from '../core/persistence/state-store.ts';

class Store {
  record: StateRecord | null = null;
  async save(record: StateWrite<unknown>, expectedVersion: number | null): Promise<StateRecord> {
    assert.equal(this.record?.version ?? null, expectedVersion);
    this.record = { ...record, version: (this.record?.version ?? 0) + 1 };
    return this.record;
  }
  get() { return this.record; }
}

const snapshot = (equity: number, asOf: number, transfer = 0) => ({
  equity, realizedPnl: 0, unrealizedPnl: 0, fees: 2, externalCapitalTransfer: transfer, asOf,
});

test('daily drawdown establishes a brokerage-equity baseline, includes transfers, and blocks new risk', async () => {
  const store = new Store();
  const controller = new DailyDrawdownController('tenant', 10, '00:00', store);
  await controller.refresh(snapshot(1000, Date.UTC(2026, 11, 29, 1)));
  assert.equal(controller.status().riskIncreaseAllowed, true);
  await controller.refresh(snapshot(900, Date.UTC(2026, 11, 29, 2)));
  assert.equal(controller.status().drawdownPct, 10);
  assert.equal(controller.status().riskIncreaseAllowed, false);
  assert.throws(() => controller.assertRiskIncreaseAllowed(), /DAILY_DRAWDOWN_LIMIT_PCT/);
  await controller.refresh(snapshot(1100, Date.UTC(2026, 11, 29, 3), 100));
  assert.equal(controller.status().drawdownPct, 0);
});

test('daily drawdown state survives controller recreation and resets at rollover', async () => {
  const store = new Store();
  const first = new DailyDrawdownController('tenant', 5, '09:30', store);
  await first.refresh(snapshot(1000, Date.UTC(2026, 11, 29, 10)));
  await first.refresh(snapshot(950, Date.UTC(2026, 11, 29, 11)));
  const recovered = new DailyDrawdownController('tenant', 5, '09:30', store);
  await recovered.recover();
  assert.equal(recovered.status().drawdownPct, 5);
  await recovered.refresh(snapshot(950, Date.UTC(2026, 11, 30, 10)));
  assert.equal(recovered.status().baselineEquity, 950);
  assert.equal(recovered.status().drawdownPct, 0);
});
