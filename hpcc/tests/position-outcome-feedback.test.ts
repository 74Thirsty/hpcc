import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVwapReclaim, type MarketBar, type Quote } from '../core/trading/strategies/vwap-reclaim.ts';
import { createDeterministicSimulator, createTradingLifecycle } from '../core/trading/lifecycle.ts';
import {
  InMemoryPositionRepository,
  PositionOutcomeTracker,
  PostgresPositionRepository,
} from '../core/trading/position-lifecycle.ts';
import {
  StrategyPerformanceService,
  type PersistedStrategyOutcome,
  type StrategyOutcomeRepository,
} from '../core/trading/strategy-performance.ts';

const barsForLong = (): MarketBar[] => {
  const bars = Array.from({ length: 29 }, (_, i) => ({
    timestamp: i + 1, high: 100.2, low: 99.8, close: i === 28 ? 99.5 : 100, volume: 100,
  }));
  bars.push({ timestamp: 30, high: 101.3, low: 100.8, close: 101.2, volume: 200 });
  return bars;
};
const quote: Quote = { bid: 101.19, ask: 101.21, observedAt: 30, maxAge: 5 };

class Outcomes implements StrategyOutcomeRepository {
  readonly rows: PersistedStrategyOutcome[] = [];
  async record(row: PersistedStrategyOutcome): Promise<boolean> {
    if (this.rows.some((entry) => entry.tenantId === row.tenantId && entry.accountId === row.accountId && entry.outcomeId === row.outcomeId)) return false;
    this.rows.push(row);
    return true;
  }
  async list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }) {
    return this.rows.filter((row) =>
      row.tenantId === input.tenantId && row.accountId === input.accountId && row.strategyId === input.strategyId &&
      (!input.marketRegime || row.marketRegime === input.marketRegime));
  }
}

const reservationFixture = () => {
  const claimed = new Map<string, string>();
  return {
    async reserveExecution(input: { tenantId: string; accountId: string; idempotencyKey: string }) {
      const key = `${input.tenantId}:${input.accountId}:${input.idempotencyKey}`;
      if (claimed.has(key)) return false;
      claimed.set(key, 'RESERVED');
      return true;
    },
    async transitionExecutionReservation(input: { tenantId: string; accountId: string; idempotencyKey: string; from: string; to: string }) {
      const key = `${input.tenantId}:${input.accountId}:${input.idempotencyKey}`;
      if (claimed.get(key) !== input.from) return false;
      claimed.set(key, input.to);
      return true;
    },
  };
};

const verifiedCost = { assetClass: 'equity', spread: 0.02, slippageBps: 2, feePerShare: 0.005, feeScheduleVerified: true };

test('an automated simulated fill registers an open position and a target quote records a net strategy outcome', async () => {
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const positions = new InMemoryPositionRepository();
  const tracker = new PositionOutcomeTracker({ repository: positions, performance, clock: () => 1_000 });

  const lifecycle = createTradingLifecycle({
    simulator: createDeterministicSimulator(),
    reservations: reservationFixture(),
    authorize: async () => ({ allowed: true, decisionId: 'auth-feedback' }),
    risk: async () => ({ allowed: true, quantity: 2, maxLoss: 4, decisionId: 'risk-feedback' }),
    onPositionOpened: async ({ tenantId, accountId, assignmentId, position }) => {
      await tracker.registerFromFill({
        tenantId, accountId, assignmentId, position, marketRegime: 'trend',
        observationKind: 'paper', cost: verifiedCost, openedAt: 900,
      });
    },
  });
  const opened = await lifecycle.process({
    assignmentId: 'feedback-task',
    signal: detectVwapReclaim({ instrument: 'TEST', timeframe: '5m', bars: barsForLong(), quote }),
    account: { tenantId: 'tenant-a', id: 'account-a', buyingPower: 1_000 },
  });
  assert.equal(opened.status, 'POSITION_OPEN');
  if (opened.status !== 'POSITION_OPEN') return;

  const open = await positions.get('tenant-a', opened.position.id);
  assert.equal(open?.status, 'OPEN');
  assert.equal(open?.strategyId, 'scalp_vwap_reclaim');

  const updates = await tracker.applyQuote({
    tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: opened.position.target, now: 1_100,
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].action, 'CLOSED');
  assert.equal(updates[0].record.exit?.reason, 'profit_target');
  assert.ok((updates[0].record.exit?.totalCost ?? 0) > 0);
  assert.equal(updates[0].outcomeRecorded, true);

  assert.equal(outcomes.rows.length, 1);
  assert.equal(outcomes.rows[0].outcomeId, `position:${opened.position.id}`);
  assert.equal(outcomes.rows[0].strategyId, 'scalp_vwap_reclaim');
  assert.equal(outcomes.rows[0].observationKind, 'paper');
  assert.equal(outcomes.rows[0].outcomeBinaryNet, true);

  const posterior = await performance.posterior({ tenantId: 'tenant-a', accountId: 'account-a', strategyId: 'scalp_vwap_reclaim', marketRegime: 'trend' });
  assert.equal(posterior.ok, true);
  if (posterior.ok) {
    assert.equal(posterior.observations.n, 1);
    assert.equal(posterior.observations.wins, 1);
  }
});

test('a stop-loss quote records a losing net outcome once and duplicate updates are idempotent', async () => {
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const repository = new InMemoryPositionRepository();
  const tracker = new PositionOutcomeTracker({ repository, performance, clock: () => 2_000 });
  await tracker.registerFromFill({
    tenantId: 'tenant-a', accountId: 'account-a', assignmentId: 'task-1', marketRegime: 'range',
    observationKind: 'paper', cost: verifiedCost, openedAt: 1_000,
    position: {
      id: 'position:sim-loss', accountId: 'account-a', instrument: 'TEST', strategyId: 'scalp_vwap_reclaim',
      direction: 'SHORT', quantity: 3, entry: 100, stop: 102, target: 90, status: 'OPEN',
    },
  });

  const hold = await tracker.applyQuote({ tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: 99, now: 2_010 });
  assert.equal(hold[0].action, 'HOLD');
  assert.equal(outcomes.rows.length, 0);

  const closed = await tracker.applyQuote({ tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: 103, now: 2_020 });
  assert.equal(closed[0].action, 'CLOSED');
  assert.equal(closed[0].record.exit?.reason, 'stop_loss');
  assert.equal(closed[0].record.exit?.netPnl, -9 - closed[0].record.exit!.totalCost);
  assert.equal(closed[0].record.exit?.outcomeBinaryNet, false);
  assert.equal(outcomes.rows.length, 1);
  assert.equal(outcomes.rows[0].outcomeBinaryNet, false);

  const duplicate = await tracker.applyQuote({ tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: 103, now: 2_030 });
  assert.deepEqual(duplicate, []);
  assert.equal(outcomes.rows.length, 1);
});

test('position outcome tracking fails closed on unverified fee schedules and malformed quotes', async () => {
  const performance = new StrategyPerformanceService(new Outcomes());
  const positions = new InMemoryPositionRepository();
  const tracker = new PositionOutcomeTracker({ repository: positions, performance });
  await assert.rejects(() => tracker.registerFromFill({
    tenantId: 'tenant-a', accountId: 'account-a', assignmentId: 'task-1', marketRegime: 'trend',
    observationKind: 'paper', cost: { ...verifiedCost, feeScheduleVerified: false }, openedAt: 1_000,
    position: {
      id: 'position:unverified', accountId: 'account-a', instrument: 'TEST', strategyId: 's1',
      direction: 'LONG', quantity: 1, entry: 100, stop: 95, target: 110, status: 'OPEN',
    },
  }), /verified fee/i);
  assert.equal(await positions.get('tenant-a', 'position:unverified'), null);
  await assert.rejects(
    () => tracker.applyQuote({ tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: Number.NaN }),
    /price/i,
  );
});

test('open positions persist across tracker instances and recover through the repository', async () => {
  const outcomes = new Outcomes();
  const performance = new StrategyPerformanceService(outcomes);
  const repository = new InMemoryPositionRepository();
  const first = new PositionOutcomeTracker({ repository, performance });
  await first.registerFromFill({
    tenantId: 'tenant-a', accountId: 'account-a', assignmentId: 'task-1', marketRegime: 'trend',
    observationKind: 'paper', cost: verifiedCost, openedAt: 1_000,
    position: {
      id: 'position:recovered', accountId: 'account-a', instrument: 'TEST', strategyId: 's2',
      direction: 'LONG', quantity: 1, entry: 100, stop: 95, target: 110, status: 'OPEN',
    },
  });
  const second = new PositionOutcomeTracker({ repository, performance });
  const updates = await second.applyQuote({ tenantId: 'tenant-a', accountId: 'account-a', instrument: 'TEST', price: 111, now: 2_000 });
  assert.equal(updates[0].action, 'CLOSED');
  assert.equal(outcomes.rows.length, 1);
});

test('postgres position repository writes versioned tenant-scoped state and lists open scoped positions', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const payload = {
    tenantId: 'tenant-a', accountId: 'account-a', assignmentId: 'task-1', positionId: 'position:1',
    strategyId: 's1', instrument: 'TEST', direction: 'LONG' as const, quantity: 1, entry: 100, stop: 95,
    target: 110, marketRegime: 'trend', observationKind: 'paper' as const, cost: verifiedCost, status: 'OPEN' as const,
    openedAt: 1, updatedAt: 1, version: 1,
  };
  const client = {
    async query(sql: string, values: readonly unknown[] = []) {
      calls.push({ sql, values });
      if (sql.startsWith('SELECT')) return { rows: [{ version: 1, payload }] };
      return { rows: [{ version: Number(values[4] ?? 1), payload: JSON.parse(String(values[3] ?? '{}')) }] };
    },
  };
  const repository = new PostgresPositionRepository(client);
  const saved = await repository.save(payload, null);
  assert.equal(saved.version, 1);
  assert.match(calls[0].sql, /namespace/);
  assert.equal(calls[0].values[0], 'tenant-a');
  assert.equal(calls[0].values[1], 'positions');
  const listed = await repository.listOpen('tenant-a', 'account-a', 'TEST');
  assert.equal(listed.length, 1);
  assert.match(calls[1].sql, /payload->>'status' = 'OPEN'/);
  assert.match(calls[1].sql, /payload->>'accountId' = \$3/);
  assert.match(calls[1].sql, /payload->>'instrument' = \$4/);
});
