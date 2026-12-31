import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTradeFlowImbalance } from '../core/trading/strategies/micro-trade-flow-imbalance.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 102, low: 98, close: 100, volume: 10 }));

test('STRATEGY-019 signals on aggressor-side time-and-sales flow imbalance', () => {
  const timeAndSales = [
    ...Array.from({ length: 8 }, () => ({ size: 10, side: 'buy' })),
    ...Array.from({ length: 2 }, () => ({ size: 10, side: 'sell' })),
  ];
  const result = detectTradeFlowImbalance({
    instrument: 'LINKUSD', timeframe: '5m', bars,
    quote: { mid: 100, bid: 99.9, ask: 100.1 }, timeAndSales,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'micro_trade_flow_imbalance');
  assert.equal(result.strategyVersion, '1.0.0');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 100);
  assert.equal(result.stop, 97.2);
  assert.equal(result.target, 104);
  assert.equal(result.strength, 0.6);
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-019.md');
  assert.equal(result.evidence.buyVolume, 80);
  assert.equal(result.evidence.sellVolume, 20);
  assert.equal(result.evidence.totalVolume, 100);
  assert.equal(result.evidence.imbalance, 0.6);
  assert.equal(result.evidence.tradeCount, 10);
});

test('STRATEGY-019 declines balanced flow and reports missing/malformed tapes', () => {
  const balanced = Array.from({ length: 10 }, (_, i) => ({ size: 10, side: i % 2 === 0 ? 'buy' : 'sell' }));
  const neutral = detectTradeFlowImbalance({
    instrument: 'LINKUSD', timeframe: '5m', bars, quote: { mid: 100 }, timeAndSales: balanced,
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'flow_imbalance_neutral');
    assert.equal(neutral.strategyId, 'micro_trade_flow_imbalance');
    assert.equal(neutral.evidence?.imbalance, 0);
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-019.md');
  }
  const missing = detectTradeFlowImbalance({ instrument: 'LINKUSD', timeframe: '5m', bars, quote: { mid: 100 } });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missing.missingData, ['time_and_sales', 'aggressor_side']);
  const malformed = detectTradeFlowImbalance({
    instrument: 'LINKUSD', timeframe: '5m', bars, quote: { mid: 100 },
    timeAndSales: [{ size: 10, side: 'unknown' }],
  });
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  if (malformed.status === 'INSUFFICIENT_DATA') assert.equal(malformed.reason, 'invalid_trade_flow_inputs');
});
