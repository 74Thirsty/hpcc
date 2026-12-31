import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateExecutionCosts, netExpectedValue } from '../core/trading/cost-model.ts';

test('equity execution cost model accounts for round-trip spread, slippage and fees', () => {
  const result = estimateExecutionCosts({ assetClass: 'equity', entry: 100, stop: 98, quantity: 2, spread: 0.1, slippageBps: 5, feePerShare: 0.01 });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.totalCost, 0.1 * 2 + 100 * 0.0005 * 2 * 2 + 0.01 * 2 * 2);
    assert.equal(result.costToRiskRatio, result.totalCost / 4);
  }
});

test('unverified equity fee assumptions are never treated as verified zero costs', () => {
  const assumed = estimateExecutionCosts({ assetClass: 'equity', entry: 100, stop: 98, quantity: 1 });
  assert.equal(assumed.ok, true);
  if (assumed.ok) assert.equal(assumed.feeRateVerified, false);
  const verifiedFree = estimateExecutionCosts({ assetClass: 'equity', entry: 100, stop: 98, quantity: 1, feeScheduleVerified: true });
  assert.equal(verifiedFree.ok, true);
  if (verifiedFree.ok) assert.equal(verifiedFree.feeRateVerified, true);
});
test('crypto cost model marks fee assumptions and includes visible-depth penalty', () => {
  const result = estimateExecutionCosts({ assetClass: 'crypto', entry: 100, stop: 95, quantity: 1, spread: 0.2, bidDepth: 2, askDepth: 2, feeRate: 0.001, feeRateVerified: false });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.feeRateVerified, false);
    assert.ok(result.slippageDepthPenaltyBps > 0);
    assert.ok(result.totalCost > 0);
  }
});

test('net expected value applies round-trip trading cost to both win and loss outcomes', () => {
  const result = netExpectedValue({ winProbability: 0.6, averageWinGross: 10, averageLossGross: 5, costPerTrade: 1 });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(Math.abs(result.expectedValue - 3) < 1e-12);
    assert.equal(result.netAverageWin, 9);
    assert.equal(result.netAverageLoss, 6);
    assert.equal(result.costPerTrade, 1);
  }
  assert.equal(netExpectedValue({ winProbability: 1.5, averageWinGross: 10, averageLossGross: 5 }).ok, false);
});
