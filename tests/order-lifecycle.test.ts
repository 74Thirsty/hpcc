import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AccountLedger,
  InMemoryAccountRepository,
  InMemoryOrderRepository,
  OrderLifecycle,
  PostgresAccountRepository,
  PostgresOrderRepository,
  createDeterministicOrderExecutor,
  type AccountRepository,
  type OrderExecutionAdapter,
  type OrderRepository,
  type TradingOrderRecord,
} from '../core/trading/order-lifecycle.ts';
import { InMemoryPositionRepository } from '../core/trading/position-lifecycle.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';
import { parseTradingConfiguration } from '../core/application/trading-configuration.ts';

const orderInput = {
  tenantId: 'tenant-a',
  accountId: 'account-a',
  assignmentId: 'assignment-1',
  strategyId: 'scalp_vwap_reclaim',
  instrument: 'AAPL',
  direction: 'LONG' as const,
  orderType: 'LIMIT' as const,
  quantity: 2,
  limitPrice: 100,
  referencePrice: 100,
  idempotencyKey: 'signal-1:account-a:AAPL:LONG',
};

test('account ledger reserves, captures and releases buying power durably and idempotently', async () => {
  const repository = new InMemoryAccountRepository();
  const ledger = new AccountLedger({ repository, clock: () => 1_000 });
  const opened = await ledger.openAccount({
    tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 1_000,
  });
  assert.equal(opened.buyingPower, 1_000);
  assert.equal(opened.reservedBuyingPower, 0);
  assert.equal(ledger.availableBuyingPower(opened), 1_000);

  const reserved = await ledger.reserve({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1', amount: 400,
  });
  assert.equal(reserved.reservedBuyingPower, 400);
  assert.equal(ledger.availableBuyingPower(reserved), 600);
  assert.equal((await ledger.reserve({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1', amount: 400,
  })).reservedBuyingPower, 400);
  await assert.rejects(() => ledger.reserve({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1', amount: 350,
  }), /reservation conflict/i);
  await assert.rejects(() => ledger.reserve({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-2', amount: 700,
  }), /insufficient_buying_power/);

  const partial = await ledger.capture({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1', amount: 100,
  });
  assert.equal(partial.reservedBuyingPower, 300);
  assert.equal(partial.buyingPower, 900);
  assert.equal(ledger.availableBuyingPower(partial), 600);

  const released = await ledger.release({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1',
  });
  assert.equal(released.reservedBuyingPower, 0);
  assert.equal(released.buyingPower, 900);
  assert.equal((await ledger.release({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1',
  })).reservedBuyingPower, 0);

  const restarted = new AccountLedger({ repository, clock: () => 2_000 });
  const recovered = await restarted.getAccount('tenant-a', 'account-a');
  assert.equal(recovered?.buyingPower, 900);
  assert.equal(recovered?.reservedBuyingPower, 0);
  assert.equal((await restarted.release({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-1',
  })).buyingPower, 900);

  await restarted.setStatus({ tenantId: 'tenant-a', accountId: 'account-a', status: 'SUSPENDED' });
  await assert.rejects(() => restarted.reserve({
    tenantId: 'tenant-a', accountId: 'account-a', reservationKey: 'order-3', amount: 10,
  }), /suspended/);
});

test('submits an idempotent order, captures filled notional and releases price-improvement reserve', async () => {
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const ledger = new AccountLedger({ repository: accounts, clock: () => 1_000 });
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 1_000 });
  let submissions = 0;
  const executor: OrderExecutionAdapter = {
    async submit() {
      submissions += 1;
      return {
        status: 'FILLED', brokerOrderId: 'sim-order-1',
        fills: [{ fillId: 'fill-1', quantity: 2, price: 99, fee: 1, at: 1_010 }],
      };
    },
    async cancel() { return { status: 'CANCELLED', reason: 'not_expected', at: 1_020 }; },
    async reconcile() { return { status: 'UNKNOWN', at: 1_030 }; },
  };
  const openedPositions: string[] = [];
  const lifecycle = new OrderLifecycle({
    orders, accounts, execution: executor, clock: () => 1_000,
    onOrderFilled: async (order) => { openedPositions.push(order.orderId); },
  });
  const result = await lifecycle.submit(orderInput);
  assert.equal(result.created, true);
  assert.equal(result.order.status, 'FILLED');
  assert.equal(result.order.filledQuantity, 2);
  assert.equal(result.order.averageFillPrice, 99);
  assert.equal(result.order.totalFees, 1);
  assert.equal(result.order.simulated, true);
  assert.equal(result.order.liveExecution, false);
  assert.equal(result.order.executionAuthorized, false);
  assert.equal(result.order.brokerOrderId, 'sim-order-1');
  assert.match(result.order.orderId, /^order:[a-f0-9]{64}$/);
  assert.deepEqual(result.order.transitions.map((transition) => transition.to), [
    'CREATED', 'RESERVED', 'SUBMITTED', 'FILLED',
  ]);
  assert.equal(submissions, 1);
  assert.deepEqual(openedPositions, [result.order.orderId]);
  const account = await ledger.getAccount('tenant-a', 'account-a');
  assert.equal(account?.reservedBuyingPower, 0);
  assert.equal(account?.buyingPower, 801);

  const duplicate = await lifecycle.submit(orderInput);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.order.orderId, result.order.orderId);
  assert.equal(duplicate.order.version, result.order.version);
  assert.equal(submissions, 1);
  assert.equal(openedPositions.length, 1);
  await assert.rejects(() => lifecycle.submit({ ...orderInput, quantity: 3 }), /idempotency conflict/i);
});

test('handles accepted, partial, duplicate, overfill and terminal reconciliation without double accounting', async () => {
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const ledger = new AccountLedger({ repository: accounts, clock: () => 1_000 });
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 1_000 });
  const executor: OrderExecutionAdapter = {
    async submit() { return { status: 'ACCEPTED', brokerOrderId: 'broker-123' }; },
    async cancel() { return { status: 'UNKNOWN', at: 1_500 }; },
    async reconcile() { return { status: 'UNKNOWN', at: 1_500 }; },
  };
  const lifecycle = new OrderLifecycle({ orders, accounts, execution: executor, clock: () => 1_000 });
  const submitted = await lifecycle.submit(orderInput);
  assert.equal(submitted.order.status, 'SUBMITTED');
  assert.equal(submitted.order.brokerOrderId, 'broker-123');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);

  const partial = await lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'PARTIALLY_FILLED', at: 1_100,
    fills: [{ fillId: 'f-1', quantity: 1, price: 100, fee: 0, at: 1_100 }],
  });
  assert.equal(partial.order.status, 'PARTIALLY_FILLED');
  assert.equal(partial.order.filledQuantity, 1);
  assert.equal(partial.order.averageFillPrice, 100);
  let account = await ledger.getAccount('tenant-a', 'account-a');
  assert.equal(account?.buyingPower, 900);
  assert.equal(account?.reservedBuyingPower, 100);

  const duplicateFill = await lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'PARTIALLY_FILLED', at: 1_110,
    fills: [{ fillId: 'f-1', quantity: 1, price: 100, fee: 0, at: 1_100 }],
  });
  assert.equal(duplicateFill.order.fills.length, 1);
  assert.equal(duplicateFill.order.version, partial.order.version);
  account = await ledger.getAccount('tenant-a', 'account-a');
  assert.equal(account?.buyingPower, 900);
  assert.equal(account?.reservedBuyingPower, 100);

  const filled = await lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'FILLED', at: 1_200,
    fills: [
      { fillId: 'f-1', quantity: 1, price: 100, fee: 0, at: 1_100 },
      { fillId: 'f-2', quantity: 1, price: 98, fee: 0, at: 1_200 },
    ],
  });
  assert.equal(filled.order.status, 'FILLED');
  assert.equal(filled.order.filledQuantity, 2);
  assert.equal(filled.order.averageFillPrice, 99);
  assert.equal(filled.order.reconciliation?.brokerStatus, 'FILLED');
  account = await ledger.getAccount('tenant-a', 'account-a');
  assert.equal(account?.buyingPower, 802);
  assert.equal(account?.reservedBuyingPower, 0);

  const finalDuplicate = await lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'FILLED', at: 1_300,
    fills: [{ fillId: 'f-1', quantity: 1, price: 100, fee: 0, at: 1_100 }],
  });
  assert.equal(finalDuplicate.order.status, 'FILLED');
  assert.equal(finalDuplicate.order.version, filled.order.version);
  await assert.rejects(() => lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'CANCELLED', at: 1_400,
  }), /terminal order/i);
  await assert.rejects(() => lifecycle.reconcile('tenant-a', submitted.order.orderId, {
    status: 'FILLED', at: 1_400,
    fills: [{ fillId: 'f-3', quantity: 1, price: 100, fee: 0, at: 1_400 }],
  }), /overfill|terminal/i);

  const second = await lifecycle.submit({ ...orderInput, idempotencyKey: 'signal-2' });
  await assert.rejects(() => lifecycle.reconcile('tenant-a', second.order.orderId, {
    status: 'PARTIALLY_FILLED', at: 2_000,
    fills: [{ fillId: 'too-much', quantity: 3, price: 100, fee: 0, at: 2_000 }],
  }), /exceeds remaining|overfill/i);
});

test('fails closed to UNKNOWN on submission timeout, recovers without duplicate submission and releases only on reconciliation', async () => {
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const ledger = new AccountLedger({ repository: accounts, clock: () => 1_000 });
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 1_000 });
  let submissions = 0;
  let cancellations = 0;
  const executor: OrderExecutionAdapter = {
    async submit() {
      submissions += 1;
      if (submissions === 1) throw new Error('broker_timeout');
      return { status: 'ACCEPTED', brokerOrderId: `broker-${submissions}` };
    },
    async cancel() {
      cancellations += 1;
      return { status: 'CANCELLED', reason: 'operator_cancel', at: 4_000 };
    },
    async reconcile() { return { status: 'UNKNOWN', at: 4_000 }; },
  };
  const firstLifecycle = new OrderLifecycle({ orders, accounts, execution: executor, clock: () => 1_000 });
  const unknown = await firstLifecycle.submit(orderInput);
  assert.equal(unknown.order.status, 'UNKNOWN');
  assert.equal(unknown.order.lastError, 'broker_timeout');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);
  const duplicate = await firstLifecycle.submit(orderInput);
  assert.equal(duplicate.order.status, 'UNKNOWN');
  assert.equal(submissions, 1);

  const restarted = new OrderLifecycle({ orders, accounts, execution: executor, clock: () => 5_000 });
  const recovery = await restarted.recoverOrders('tenant-a', { now: 5_000, timeoutMs: 1_000 });
  assert.equal(recovery.open.length, 1);
  assert.equal(recovery.unknown.length, 1);
  assert.equal(recovery.timedOut.length, 0);
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);

  const reconciled = await restarted.reconcile('tenant-a', unknown.order.orderId, {
    status: 'CANCELLED', reason: 'confirmed_not_filled', at: 5_100,
  });
  assert.equal(reconciled.order.status, 'CANCELLED');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 0);
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.buyingPower, 1_000);

  const submitted = await restarted.submit({ ...orderInput, idempotencyKey: 'signal-timeout' });
  assert.equal(submitted.order.status, 'SUBMITTED');
  const timedOut = await restarted.recoverOrders('tenant-a', { now: 7_000, timeoutMs: 1_000 });
  assert.equal(timedOut.timedOut.length, 1);
  assert.equal(timedOut.unknown.length, 1);
  assert.equal(timedOut.timedOut[0]?.status, 'UNKNOWN');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);

  const cancelled = await restarted.cancelOrder('tenant-a', submitted.order.orderId, {
    reason: 'thesis_invalidated', now: 7_100,
  });
  assert.equal(cancelled.order.status, 'CANCELLED');
  assert.equal(cancellations, 1);
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 0);
  await assert.rejects(() => restarted.cancelOrder('tenant-a', submitted.order.orderId, {
    reason: 'already_terminal', now: 7_200,
  }), /terminal order/i);
});

test('releases reservations on rejection, expire, and isolates equivalent idempotency keys by account', async () => {
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const ledger = new AccountLedger({ repository: accounts, clock: () => 1_000 });
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 500 });
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-b', brokerId: 'broker:rh', buyingPower: 500 });
  const executor: OrderExecutionAdapter = {
    async submit(input) {
      if (input.accountId === 'account-b') return { status: 'REJECTED', reason: 'broker_risk_reject', at: 1_050 };
      return { status: 'ACCEPTED', brokerOrderId: 'broker-a-1' };
    },
    async cancel() { return { status: 'CANCELLED', reason: 'cancelled', at: 1_100 }; },
    async reconcile() { return { status: 'UNKNOWN', at: 1_100 }; },
  };
  const lifecycle = new OrderLifecycle({ orders, accounts, execution: executor, clock: () => 1_000 });
  const accepted = await lifecycle.submit({ ...orderInput, now: 1_700 });
  const rejected = await lifecycle.submit({ ...orderInput, accountId: 'account-b' });
  assert.equal(rejected.order.status, 'REJECTED');
  assert.equal(rejected.order.reason, 'broker_risk_reject');
  assert.notEqual(accepted.order.orderId, rejected.order.orderId);
  assert.equal((await ledger.getAccount('tenant-a', 'account-b'))?.reservedBuyingPower, 0);
  assert.equal((await ledger.getAccount('tenant-a', 'account-b'))?.buyingPower, 500);
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);

  const expiring = await lifecycle.submit({ ...orderInput, idempotencyKey: 'expire-me', now: 1_000 });
  assert.equal(expiring.order.status, 'SUBMITTED');
  const expired = await lifecycle.expireOrders('tenant-a', { now: 2_000, timeoutMs: 500 });
  assert.equal(expired.length, 1);
  assert.equal(expired[0]?.status, 'EXPIRED');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);

  const insufficient = await lifecycle.submit({
    ...orderInput, idempotencyKey: 'too-big', quantity: 10, limitPrice: 100,
  });
  assert.equal(insufficient.order.status, 'REJECTED');
  assert.equal(insufficient.order.reason, 'insufficient_buying_power');
  assert.equal((await ledger.getAccount('tenant-a', 'account-a'))?.reservedBuyingPower, 200);
});

test('validates requests, persists order/account repositories with tenant isolation and SQL contracts', async () => {
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const ledger = new AccountLedger({ repository: accounts, clock: () => 1_000 });
  assert.throws(() => new OrderLifecycle({
    orders: orders as OrderRepository, accounts: accounts as AccountRepository,
  } as never), /execution/i);
  await assert.rejects(() => ledger.openAccount({
    tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: -1,
  }), /buying power/i);
  await ledger.openAccount({ tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', buyingPower: 1_000 });
  const lifecycle = new OrderLifecycle({
    orders, accounts, execution: createDeterministicOrderExecutor(), clock: () => 1_000,
  });
  await assert.rejects(() => lifecycle.submit({ ...orderInput, quantity: 0 }), /quantity/i);
  await assert.rejects(() => lifecycle.submit({
    ...orderInput, orderType: 'MARKET', referencePrice: undefined, limitPrice: undefined,
  }), /reference price/i);
  const created = await lifecycle.submit({ ...orderInput, orderType: 'MARKET' });
  assert.equal(created.order.status, 'FILLED');
  assert.equal(created.order.limitPrice, undefined);
  assert.equal((await orders.list('tenant-b')).length, 0);
  assert.equal((await orders.list('tenant-a')).length, 1);

  const written: Array<{ sql: string; values: readonly unknown[] }> = [];
  const payload = { ...created.order };
  const client = {
    async query(sql: string, values: readonly unknown[] = []) {
      written.push({ sql, values });
      if (sql.startsWith('INSERT INTO hpcc_orders')) return { rows: [{ version: 1, payload }] };
      if (sql.startsWith('INSERT INTO hpcc_state')) return { rows: [{ version: 1, payload: JSON.parse(String(values[3])) }] };
      if (sql.startsWith('UPDATE hpcc_orders')) return { rows: [{ version: Number(values[5]), payload }] };
      if (sql.startsWith('SELECT')) return { rows: [{ version: 1, payload }] };
      return { rows: [] };
    },
  };
  const orderRepository = new PostgresOrderRepository(client);
  const accountRepository = new PostgresAccountRepository(client);
  const savedOrder = await orderRepository.insert({
    ...created.order,
    version: 0,
  } as unknown as TradingOrderRecord & { version: 0 });
  assert.equal(savedOrder.order.version, 1);
  assert.match(written.at(-1)!.sql, /hpcc_orders/);
  const updatedOrder = await orderRepository.save({ ...created.order, status: 'CANCELLED' }, 1);
  assert.equal(updatedOrder.version, 2);
  assert.match(written.at(-1)!.sql, /WHERE tenant_id = \$1 AND order_id = \$2 AND version = \$3/);
  const listedOrders = await orderRepository.list('tenant-a', { statuses: ['FILLED'] });
  assert.equal(listedOrders.length, 1);
  assert.match(written.at(-1)!.sql, /hpcc_orders/);
  assert.ok(written.at(-1)!.values.includes('tenant-a'));

  const accountPayload = {
    tenantId: 'tenant-a', accountId: 'account-a', brokerId: 'broker:rh', currency: 'USD',
    buyingPower: 1_000, reservedBuyingPower: 0, reservations: {},
    status: 'ACTIVE', openedAt: 1_000, updatedAt: 1_000, version: 1,
  };
  const savedAccount = await accountRepository.save(accountPayload as never, null);
  assert.equal(savedAccount.version, 1);
  const loadedAccount = await accountRepository.get('tenant-a', 'account-a');
  assert.equal(loadedAccount?.accountId, 'account-a');
  await assert.rejects(() => accountRepository.get('', 'account-a'), /tenant/i);
});

test('runtime authorizes account, order, reconciliation, cancellation, recovery and fill-to-position hooks', async () => {
  const { createHpccRuntime } = await import('../core/application/runtime.ts');
  const accounts = new InMemoryAccountRepository();
  const orders = new InMemoryOrderRepository();
  const positions = new InMemoryPositionRepository();
  let submitted = 0;
  const executor: OrderExecutionAdapter = {
    async submit() {
      submitted += 1;
      return { status: 'ACCEPTED', brokerOrderId: `runtime-broker-${submitted}` };
    },
    async cancel() { return { status: 'CANCELLED', reason: 'runtime_cancel', at: 2_000 }; },
    async reconcile() { return { status: 'UNKNOWN', at: 2_000 }; },
  };
  const organization = {
    organizationId: 'org',
    positions: [
      {
        id: 'trader', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
        capabilities: ['order:submit', 'order:prepare', 'order:monitor', 'order:cancel', 'strategy:performance:record'],
      },
      {
        id: 'viewer', departmentId: 'trading', parentPositionId: null, jurisdiction: ['trading'],
        capabilities: ['order:monitor'],
      },
    ],
  };
  let currentDailyLossPct = 0;
  let currentTradeLossPct = 0.5;
  let currentAggregateLossPct = 0.5;
  const makeRuntime = () => createHpccRuntime({
    organization, contextSources: [], countTokens: () => 0,
    tradingConfiguration: parseTradingConfiguration({
      TRADING_ENABLED: 'true', AUTONOMOUS_TRADING_ENABLED: 'true', EQUITY_TRADING_ENABLED: 'true',
      OPTIONS_TRADING_ENABLED: 'false', CRYPTO_TRADING_ENABLED: 'false', FOREX_TRADING_ENABLED: 'false',
      FUTURES_TRADING_ENABLED: 'false', SHORT_SELLING_ENABLED: 'false', MARGIN_TRADING_ENABLED: 'false',
      OVERNIGHT_POSITIONS_ENABLED: 'false', EXTENDED_HOURS_TRADING_ENABLED: 'false', MAX_OPEN_POSITIONS: '1',
      MAX_DAILY_LOSS_PCT: '1', MAX_PER_TRADE_LOSS_PCT: '1', MAX_AGGREGATE_LOSS_PCT: '3',
    }),
    assets: [{ id: 'AAPL', assetClass: 'equities', identifiers: { symbol: 'AAPL' }, venues: ['NASDAQ'],
      brokerIds: ['broker:rh'], marketHours: ['regular'], restrictions: [], minimumOrder: { shares: 1 },
      liquidity: {}, dataSources: ['fixture'], compatibleStrategyIds: ['scalp_vwap_reclaim'], version: 1 }],
    accounts, orders, orderExecution: executor, positionRepository: positions, runtimeServices: ASSE_RUNTIME_SERVICES,
    tradingLossExposure: async () => ({ dailyLossPct: currentDailyLossPct, proposedTradeLossPct: currentTradeLossPct, aggregateLossPct: currentAggregateLossPct }),
  });
  const runtime = makeRuntime();
  const account = await runtime.registerTradingAccount('trader', 'trading', {
    accountId: 'acct', brokerId: 'broker:rh', buyingPower: 1_000, now: 1_000,
  });
  assert.equal(account.buyingPower, 1_000);
  const concurrentResults = await Promise.allSettled([
    runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-concurrent-a' }),
    runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-concurrent-b' }),
  ]);
  assert.equal(concurrentResults.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.equal(concurrentResults.filter((entry) => entry.status === 'rejected').length, 1);
  const successfulSubmission = concurrentResults.find((entry) => entry.status === 'fulfilled');
  assert.ok(successfulSubmission && successfulSubmission.status === 'fulfilled');
  const result = successfulSubmission.value;
  assert.equal(result.order.status, 'SUBMITTED');
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-margin-denied', margin: true }), /MARGIN_TRADING_ENABLED/);
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-overnight-denied', overnight: true }), /OVERNIGHT_POSITIONS_ENABLED/);
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-extended-denied', extendedHours: true }), /EXTENDED_HOURS_TRADING_ENABLED/);
  currentDailyLossPct = 1;
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-loss-denied' }), /MAX_DAILY_LOSS_PCT/);
  currentDailyLossPct = 0;
  currentTradeLossPct = 1.01;
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-per-trade-loss-denied' }), /MAX_PER_TRADE_LOSS_PCT/);
  currentTradeLossPct = 0.5;
  currentAggregateLossPct = 2.6;
  await assert.rejects(() => runtime.submitTradingOrder('trader', 'trading', { ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-aggregate-loss-denied' }), /MAX_AGGREGATE_LOSS_PCT/);
  currentAggregateLossPct = 0.5;
  assert.equal((await runtime.getTradingOrder('viewer', 'trading', result.order.orderId))?.orderId, result.order.orderId);
  assert.equal((await runtime.listTradingOrders('viewer', 'trading', { openOnly: true })).length, 1);
  const partial = await runtime.reconcileTradingOrder('trader', 'trading', result.order.orderId, {
    status: 'PARTIALLY_FILLED', at: 1_500,
    fills: [{ fillId: 'runtime-fill-1', quantity: 1, price: 100, fee: 0, at: 1_500 }],
  });
  assert.equal(partial.order.status, 'PARTIALLY_FILLED');
  const cancelled = await runtime.cancelTradingOrder('trader', 'trading', result.order.orderId, {
    reason: 'runtime_cancel', now: 1_600,
  });
  assert.equal(cancelled.order.status, 'CANCELLED');
  assert.equal((await runtime.getTradingAccount('viewer', 'trading', 'acct'))?.reservedBuyingPower, 0);

  await assert.rejects(() => runtime.submitTradingOrder('viewer', 'trading', { ...orderInput, accountId: 'acct' }), /order:submit/);
  await assert.rejects(() => runtime.cancelTradingOrder('viewer', 'trading', result.order.orderId, { reason: 'x' }), /order:cancel/);
  await assert.rejects(() => runtime.registerTradingAccount('trader', 'elsewhere', {
    accountId: 'acct2', brokerId: 'broker:rh', buyingPower: 100,
  }), /jurisdiction/i);
  await assert.rejects(() => runtime.registerTradingAccount('viewer', 'trading', {
    accountId: 'acct2', brokerId: 'broker:rh', buyingPower: 100,
  }), /order:submit/);

  const openRuntime = makeRuntime();
  const recovered = await openRuntime.recoverTradingState('trader', 'trading', { now: 3_000, timeoutMs: 500 });
  assert.equal(recovered.open.length, 0);
  const second = await openRuntime.submitTradingOrder('trader', 'trading', {
    ...orderInput, accountId: 'acct', idempotencyKey: 'runtime-open', now: 3_000,
  });
  const restarted = makeRuntime();
  const recoveredOpen = await restarted.recoverTradingState('viewer', 'trading', { now: 3_500, timeoutMs: 500 });
  assert.equal(recoveredOpen.open.length, 1);
  assert.equal(recoveredOpen.timedOut.length, 1);
  assert.equal(recoveredOpen.timedOut[0]?.orderId, second.order.orderId);
  assert.equal(recoveredOpen.unknown.length, 1);
});
