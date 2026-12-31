import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresStrategyOutcomeRepository } from '../core/trading/strategy-performance.ts';

test('PostgreSQL strategy outcome repository scopes persistence and posterior reads to tenant and account', async () => {
  const calls: { text: string; values?: readonly unknown[] }[] = [];
  const client = { async query(text: string, values?: readonly unknown[]) {
    calls.push({ text, values });
    if (text.includes('INSERT INTO hpcc_strategy_outcomes')) return { rows: [{ outcomeId: 'o-1' }] };
    return { rows: [{ strategyId: 's-1', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true }] };
  } };
  const repository = new PostgresStrategyOutcomeRepository(client);
  assert.equal(await repository.record({ tenantId: 't-1', accountId: 'a-1', outcomeId: 'o-1', strategyId: 's-1', marketRegime: 'trend', observationKind: 'paper', outcomeBinaryNet: true }), true);
  const rows = await repository.list({ tenantId: 't-1', accountId: 'a-1', strategyId: 's-1', marketRegime: 'trend' });
  assert.equal(rows.length, 1);
  assert.deepEqual(calls[0].values, ['t-1', 'a-1', 'o-1', 's-1', 'trend', 'paper', true]);
  assert.deepEqual(calls[1].values, ['t-1', 'a-1', 's-1', 'trend']);
  assert.match(calls[0].text, /ON CONFLICT \(tenant_id, account_id, outcome_id\) DO NOTHING/);
  assert.match(calls[1].text, /tenant_id = \$1 AND account_id = \$2 AND strategy_id = \$3 AND \(\$4::text IS NULL OR market_regime = \$4\)/);
});
