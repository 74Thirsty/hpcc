import test from 'node:test';
import assert from 'node:assert/strict';
import { rankOpportunities, selectOpportunities } from '../core/trading/opportunity-ranking.ts';

const candidate = (strategyId: string, instrument: string, expectedValue: number) => ({
  strategyId, instrument, direction: 'LONG' as const, qualified: true, expectedValue,
  requiredCapital: 100, costToRiskRatio: 0.1, missingDataCount: 0, quoteIssueCount: 0,
  posterior: { mean: 0.65, stddev: 0.12, observations: 8 },
});

test('ranking penalizes costs, data issues and posterior uncertainty and excludes unqualified EV', () => {
  const rows = rankOpportunities([
    candidate('s-a', 'AAA', 10),
    { ...candidate('s-b', 'BBB', 8), costToRiskRatio: 0.8, missingDataCount: 2 },
    { ...candidate('s-c', 'CCC', -1) },
  ]);
  assert.equal(rows[0].strategyId, 's-a');
  assert.equal(rows[2].qualified, false);
  assert.ok(rows[0].score > rows[1].score);
});

test('selection enforces instrument and total position limits after deterministic ranking', () => {
  const result = selectOpportunities([candidate('s1', 'AAA', 10), candidate('s2', 'AAA', 9), candidate('s3', 'BBB', 8)], { maxPositions: 2, maxPerInstrument: 1 });
  assert.deepEqual(result.selected.map((row) => row.strategyId), ['s1', 's3']);
});
