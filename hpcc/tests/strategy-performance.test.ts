import test from 'node:test';
import assert from 'node:assert/strict';
import { StrategyPerformanceService, type StrategyOutcomeRepository } from '../core/trading/strategy-performance.ts';

class MemoryOutcomes implements StrategyOutcomeRepository {
  readonly rows = new Map<string, { tenantId: string; accountId: string; outcomeId: string; strategyId: string; marketRegime: string; observationKind: 'live' | 'paper' | 'replay'; outcomeBinaryNet: boolean }>();
  async record(row: { tenantId: string; accountId: string; outcomeId: string; strategyId: string; marketRegime: string; observationKind: 'live' | 'paper' | 'replay'; outcomeBinaryNet: boolean }): Promise<boolean> {
    const key = `${row.tenantId}/${row.accountId}/${row.outcomeId}`;
    if (this.rows.has(key)) return false;
    this.rows.set(key, row);
    return true;
  }
  async list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }): Promise<readonly { strategyId: string; marketRegime: string; observationKind: 'live' | 'paper' | 'replay'; outcomeBinaryNet: boolean }[]> {
    return [...this.rows.values()].filter((row) => row.tenantId === input.tenantId && row.accountId === input.accountId && row.strategyId === input.strategyId && (!input.marketRegime || row.marketRegime === input.marketRegime));
  }
}

test('strategy performance records outcomes once and updates a tenant/account/regime posterior', async () => {
  const repository = new MemoryOutcomes();
  const service = new StrategyPerformanceService(repository);
  const outcome = { tenantId: 'tenant-a', accountId: 'account-a', outcomeId: 'fill-1', strategyId: 'adv_pivot_point_strategies', marketRegime: 'trend', observationKind: 'paper' as const, outcomeBinaryNet: true };
  assert.equal((await service.record(outcome)).recorded, true);
  assert.equal((await service.record(outcome)).recorded, false);
  await service.record({ ...outcome, accountId: 'account-b', outcomeId: 'fill-2', outcomeBinaryNet: false });
  const posterior = await service.posterior({ tenantId: 'tenant-a', accountId: 'account-a', strategyId: outcome.strategyId, marketRegime: 'trend' });
  assert.equal(posterior.ok, true);
  if (posterior.ok) assert.deepEqual(posterior.observations, { wins: 1, losses: 0, n: 1 });
  const isolated = await service.posterior({ tenantId: 'tenant-a', accountId: 'account-b', strategyId: outcome.strategyId, marketRegime: 'trend' });
  assert.equal(isolated.ok, true);
  if (isolated.ok) assert.deepEqual(isolated.observations, { wins: 0, losses: 1, n: 1 });
});
