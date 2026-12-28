import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SurveillanceCadencePlanner,
  type SurveillanceCadencePolicy,
} from '../core/trading/surveillance-cadence.ts';
import type { SurveillanceEvent } from '../core/trading/surveillance.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';

const policy: Partial<SurveillanceCadencePolicy> = {
  dormantIntervalMs: 60_000,
  monitoringIntervalMs: 15_000,
  formingIntervalMs: 5_000,
  armedIntervalMs: 2_000,
  triggeredIntervalMs: 1_000,
  qualifiedIntervalMs: 500,
  dispatchedIntervalMs: 500,
  protectiveIntervalMs: 250,
  terminalIntervalMs: 30_000,
};

test('adapts cadence across setup lifecycle, enforces latency ceilings and prioritizes protective positions', () => {
  const planner = new SurveillanceCadencePlanner(policy);
  const plan = planner.plan({
    now: 12_000,
    protectiveInstruments: ['TSLA'],
    tasks: [
      { strategyId: 's-dormant', instrument: 'AAPL', state: 'DORMANT', eventKinds: ['CANDLE'], lastEvaluatedAt: 0 },
      { strategyId: 's-monitor', instrument: 'MSFT', state: 'MONITORING', eventKinds: ['CANDLE'], lastEvaluatedAt: 0, maximumLatencyMs: 5_000 },
      { strategyId: 's-armed', instrument: 'AAPL', state: 'ARMED', eventKinds: ['PRICE'], lastEvaluatedAt: 9_000 },
      { strategyId: 's-protect', instrument: 'TSLA', state: 'MONITORING', eventKinds: ['PRICE'], lastEvaluatedAt: 10_000 },
      { strategyId: 's-qualified', instrument: 'AAPL', state: 'QUALIFIED', eventKinds: ['PRICE'], lastEvaluatedAt: 10_000 },
    ],
  });
  const byId = new Map(plan.tasks.map((task) => [`${task.strategyId}:${task.instrument}`, task]));
  assert.equal(byId.get('s-dormant:AAPL')?.intervalMs, 60_000);
  assert.equal(byId.get('s-monitor:MSFT')?.intervalMs, 5_000);
  assert.equal(byId.get('s-monitor:MSFT')?.latencyConstrained, true);
  assert.equal(byId.get('s-armed:AAPL')?.intervalMs, 2_000);
  assert.equal(byId.get('s-protect:TSLA')?.intervalMs, 250);
  assert.equal(byId.get('s-protect:TSLA')?.protective, true);
  assert.equal(byId.get('s-qualified:AAPL')?.intervalMs, 500);

  assert.deepEqual(plan.due.map((task) => `${task.strategyId}:${task.instrument}`), [
    's-protect:TSLA', 's-qualified:AAPL', 's-armed:AAPL', 's-monitor:MSFT',
  ]);
  assert.equal(byId.get('s-dormant:AAPL')?.due, false);
  assert.ok(byId.get('s-armed:AAPL')?.reasons.includes('lifecycle_armed'));
  assert.ok(byId.get('s-protect:TSLA')?.reasons.includes('protective_position_cap'));
  assert.ok(byId.get('s-monitor:MSFT')?.reasons.includes('contract_latency_cap'));

  assert.equal(plan.metrics.totalTasks, 5);
  assert.equal(plan.metrics.dueTasks, 4);
  assert.equal(plan.metrics.protectiveTasks, 1);
  assert.equal(plan.metrics.latencyConstrainedTasks, 1);
  assert.equal(plan.metrics.maxScheduledIntervalMs, 60_000);
  assert.equal(plan.metrics.minScheduledIntervalMs, 250);
  assert.equal(plan.metrics.maxOverdueMs, 7_000);
});

test('deterministic ordering breaks ties by priority, due time and identifiers without duplicate subscriptions', () => {
  const planner = new SurveillanceCadencePlanner(policy);
  const plan = planner.plan({
    now: 10_000,
    tasks: [
      { strategyId: 'b', instrument: 'AAPL', state: 'ARMED', eventKinds: ['PRICE'], lastEvaluatedAt: 1_000, priority: 1 },
      { strategyId: 'a', instrument: 'AAPL', state: 'ARMED', eventKinds: ['PRICE'], lastEvaluatedAt: 1_000, priority: 2 },
      { strategyId: 'a', instrument: 'MSFT', state: 'ARMED', eventKinds: ['PRICE'], lastEvaluatedAt: 2_000, priority: 2 },
    ],
  });
  assert.deepEqual(plan.tasks.map((task) => `${task.strategyId}:${task.instrument}`), ['a:AAPL', 'a:MSFT', 'b:AAPL']);
  assert.throws(() => planner.plan({
    now: 10_000,
    tasks: [
      { strategyId: 'a', instrument: 'AAPL', state: 'ARMED', eventKinds: ['PRICE'] },
      { strategyId: 'a', instrument: 'AAPL', state: 'MONITORING', eventKinds: ['PRICE'] },
    ],
  }), /duplicate/i);
});

test('rejects invalid policies, timestamps and task definitions', () => {
  assert.throws(() => new SurveillanceCadencePlanner({ protectiveIntervalMs: 0 }), /interval|policy/i);
  const planner = new SurveillanceCadencePlanner(policy);
  assert.throws(() => planner.plan({ now: Number.NaN, tasks: [] }), /timestamp/i);
  assert.throws(() => planner.plan({
    now: 1_000,
    tasks: [{ strategyId: '', instrument: 'AAPL', state: 'ARMED', eventKinds: ['PRICE'] }],
  }), /strategy/i);
  assert.throws(() => planner.plan({
    now: 1_000,
    tasks: [{ strategyId: 'a', instrument: 'AAPL', state: 'UNKNOWN' as never, eventKinds: ['PRICE'] }],
  }), /state/i);
});

test('runtime plans authorized cadence and executes due scheduled acquisitions with adaptive state changes', async () => {
  const { createHpccRuntime } = await import('../core/application/runtime.ts');
  const { InMemoryPositionRepository } = await import('../core/trading/position-lifecycle.ts');
  const organization = {
    organizationId: 'stratagem',
    positions: [
      { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['context:read'] },
      {
        id: 'trader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'],
        capabilities: ['strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage'],
      },
      {
        id: 'reader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'],
        capabilities: ['strategy:surveillance:read'],
      },
    ],
  };
  const contractA = {
    strategyId: 'strategy-a', version: '1.0.0', eventKinds: ['PRICE'] as const,
    dependencies: ['close'], maximumLatencyMs: 5_000,
    evaluate: (event: SurveillanceEvent) => Number(event.payload.close) >= 100
      ? { state: 'TRIGGERED' as const, reason: 'breakout', evidence: { close: event.payload.close } }
      : { state: 'MONITORING' as const, reason: 'watching', evidence: { close: event.payload.close } },
  };
  const contractB = {
    strategyId: 'strategy-b', version: '1.0.0', eventKinds: ['PRICE'] as const,
    dependencies: ['close'], evaluate: () => undefined,
  };
  const positionRepository = new InMemoryPositionRepository();
  await positionRepository.save({
    tenantId: 'tenant-a', accountId: 'acct', assignmentId: 'asg-1', positionId: 'pos-1',
    strategyId: 'strategy-b', instrument: 'TSLA', direction: 'LONG', quantity: 1,
    entry: 100, stop: 95, target: 110, marketRegime: 'trend', observationKind: 'paper',
    cost: { assetClass: 'equity', spread: 0.01, slippageBps: 1, feePerShare: 0.001, feeFlat: 0, feeScheduleVerified: true },
    status: 'OPEN', openedAt: 1_000, updatedAt: 1_000, version: 0,
  }, null);
  const runtime = createHpccRuntime({
    tenantId: 'tenant-a',
    organization,
    contextSources: [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Rules', positionIds: [], jurisdictions: [] }],
    countTokens: (text) => text.split(/\s+/).length,
    runtimeServices: ASSE_RUNTIME_SERVICES,
    surveillance: { contracts: [contractA, contractB], maxEvents: 100 },
    positionRepository,
    cadencePolicy: policy,
  });

  const plan = await runtime.planSurveillanceCadence('reader', 'trading', {
    now: 10_000, instruments: ['AAPL', 'TSLA'],
  });
  const tsla = plan.tasks.find((task) => task.strategyId === 'strategy-a' && task.instrument === 'TSLA');
  const aapl = plan.tasks.find((task) => task.strategyId === 'strategy-a' && task.instrument === 'AAPL');
  assert.equal(tsla?.protective, true);
  assert.equal(tsla?.intervalMs, 250);
  assert.equal(aapl?.intervalMs, 5_000);
  assert.equal(plan.metrics.totalTasks, 4);

  const acquisitions: Array<{ strategyId: string; instrument: string }> = [];
  const acquiredEvents: SurveillanceEvent[] = [
    { id: 'cyc-1', kind: 'PRICE', instrument: 'AAPL', occurredAt: 10_000, receivedAt: 10_000, payload: { close: 105 } },
  ];
  const cycle = await runtime.runSurveillanceCycle('trader', 'trading', {
    now: 10_000,
    instruments: ['AAPL'],
    maxTasks: 1,
    acquire: async (request) => {
      acquisitions.push({ strategyId: request.strategyId, instrument: request.instrument });
      return request.strategyId === 'strategy-a' ? acquiredEvents : [];
    },
  });
  assert.equal(acquisitions.length, 1);
  assert.equal(cycle.attempted, 1);
  assert.equal(cycle.acquiredEvents, 1);
  assert.equal(cycle.alerts.length, 1);
  assert.equal(cycle.alerts[0]!.strategyId, 'strategy-a');
  assert.equal(cycle.alerts[0]!.executionAuthorized, false);
  assert.equal(cycle.truncated, 1);

  const fasterPlan = await runtime.planSurveillanceCadence('reader', 'trading', {
    now: 10_001, instruments: ['AAPL'],
  });
  assert.equal(fasterPlan.tasks.find((task) => task.strategyId === 'strategy-a')?.state, 'TRIGGERED');
  assert.equal(fasterPlan.tasks.find((task) => task.strategyId === 'strategy-a')?.intervalMs, 1_000);

  const errors: string[] = [];
  const failingCycle = await runtime.runSurveillanceCycle('trader', 'trading', {
    now: 15_100,
    instruments: ['AAPL'],
    acquire: async () => { errors.push('called'); throw new Error('feed_unavailable'); },
  });
  assert.equal(errors.length, 2);
  assert.equal(failingCycle.errors.length, 2);
  assert.equal(failingCycle.errors[0]!.error, 'feed_unavailable');

  await assert.rejects(() => runtime.runSurveillanceCycle('reader', 'trading', {
    now: 10_000, instruments: ['AAPL'], acquire: async () => [],
  }), /strategy:evaluate/);
  await assert.rejects(() => runtime.planSurveillanceCadence('trader', 'trading', {
    now: 10_000, instruments: ['AAPL'], policy: { dormantIntervalMs: -1 },
  }), /interval/i);
});
