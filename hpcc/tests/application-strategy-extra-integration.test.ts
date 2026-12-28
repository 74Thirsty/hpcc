import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../adapters/stratagem/strategy-domain.ts';


const organization = {
  organizationId: 'stratagem',
  positions: [{ id: 'strategy-engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['trading:research'], capabilities: ['strategy:evaluate'] }],
};
const sources = [{ id: 'rules', version: '1', layer: 0, authority: 'APPROVED' as const, required: true, text: 'No authority bypass.', positionIds: [], jurisdictions: [] }];
const runtime = () => createHpccRuntime({ strategyDomain: STRATAGEM_STRATEGY_DOMAIN, tenantId: 'stratagem', organization, contextSources: sources, countTokens: (text) => text.length });

const now = Date.now();
const freshQuote = (bid: number, ask: number) => ({ bid, ask, observedAt: now, maxAge: 60_000 });

test('runtime exactly dispatches STRATEGY-033 liquidity absorption', () => {
  const bars = Array.from({ length: 15 }, (_, i) => ({ high: 102 + i, low: 100 + i, close: 101 + i }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_liquidity_absorption', {
    instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115, bid: 114.8, ask: 115.2 },
    orderFlow: { tradedVolume: 151, avgVolume: 100, priceChangePct: -0.001 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'orderflow_liquidity_absorption');
});

test('runtime exactly dispatches STRATEGY-034 liquidity sweep', () => {
  const bars = Array.from({ length: 15 }, (_, i) => ({ high: 102 + i, low: 100 + i, close: 101 + i }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_liquidity_sweep', {
    instrument: 'TEST', timeframe: '5m', bars, quote: { last: 115, ask: 115.2, bid: 114.8 }, sweep: { direction: 'UP' },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'orderflow_liquidity_sweep');
});

test('runtime exactly dispatches STRATEGY-035 volume delta', () => {
  const bars = Array.from({ length: 15 }, (_, i) => ({ high: 101 + i, low: 99 + i, close: 100 + i }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'orderflow_volume_delta', {
    instrument: 'TEST', timeframe: '5m', bars, orderFlow: { buyVolume: 70, sellVolume: 30 }, quote: { last: 115, ask: 115.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'orderflow_volume_delta');
});

test('runtime exactly dispatches STRATEGY-047 failed breakout scalper', () => {
  const bars = Array.from({ length: 25 }, (_, i) => ({ h: i === 23 ? 110 : 105, l: i === 23 ? 100 : 95, c: 100 }));
  bars[24] = { h: 110, l: 99, c: 104 };
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'scalp_failed_breakout', {
    bars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 105, bid: 104 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'scalp_failed_breakout');
});

test('runtime exactly dispatches STRATEGY-048 short-horizon mean reversion scalper', () => {
  const bars = Array.from({ length: 30 }, (_, i) => { const close = i < 29 ? 100 : 90; return { high: close + 1, low: close - 1, close, volume: 1 }; });
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'scalp_mean_reversion', {
    bars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 90, bid: 89 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'scalp_mean_reversion');
});

test('runtime exactly dispatches STRATEGY-049 micro pullback scalper', () => {
  const closes = [90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,116,115,114,115,116];
  const bars = closes.map((close, i) => ({ high: close + 1, low: close - 1, close, volume: 100 + i }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'scalp_micro_pullback', {
    bars, instrument: 'XYZ', timeframe: '1m', quoteQuality: { ask: 116.1, bid: 115.9 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'scalp_micro_pullback');
});

test('runtime exactly dispatches STRATEGY-050 momentum continuation scalper', () => {
  const bars = Array.from({ length: 30 }, (_, i) => { const close = 100 + i; return { high: close + 1, low: close - 1, close, volume: i === 29 ? 200 : 100 }; });
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'scalp_momentum_continuation', {
    bars, instrument: 'TEST', timeframe: '1m', quoteQuality: { ask: 130, bid: 129 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'scalp_momentum_continuation');
});

test('runtime exactly dispatches STRATEGY-051 opening range breakout scalper', () => {
  const bars = [
    { timestamp: '2025-01-01T09:30:00Z', high: 101, low: 99, close: 100, volume: 10 },
    { timestamp: '2025-01-01T09:40:00Z', high: 102, low: 98, close: 100, volume: 10 },
    ...Array.from({ length: 14 }, (_, i) => ({ timestamp: `2025-01-01T10:${String(i).padStart(2, '0')}:00Z`, high: 101, low: 99, close: 100, volume: 10 })),
    { timestamp: '2025-01-01T10:15:00Z', high: 104, low: 100, close: 103, volume: 30 },
  ];
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'scalp_orb_breakout', {
    instrument: 'X', timeframe: '1m', bars, openingRangeMinutes: 15, quote: { bid: 102.9, ask: 103.1, spread: 0.2 },
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'scalp_orb_breakout');
});

test('runtime exactly dispatches STRATEGY-079 Bollinger Band scalping', () => {
  const bars = Array.from({ length: 50 }, (_, i) => ({ timestamp: i, high: 102, low: 88, close: i === 49 ? 90 : 100 + Math.sin(i * 1.7), volume: 1 }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_scalp_bbands', {
    instrument: 'TEST', timeframe: '5m', quote: freshQuote(99, 101), bars,
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_scalp_bbands');
});

test('runtime exactly dispatches STRATEGY-080 EMA crossover scalping', () => {
  const closes = [...Array(49).fill(100), 104];
  const bars = closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_scalp_ema_cross', {
    instrument: 'TEST', timeframe: '5m', bars, quote: freshQuote(99, 101),
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_scalp_ema_cross');
});

test('runtime exactly dispatches STRATEGY-081 momentum scalping', () => {
  const closes = [...Array(39).fill(100), 101];
  const bars = closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_scalp_momentum', {
    instrument: 'TEST', timeframe: '5m', bars, quote: freshQuote(101, 102),
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_scalp_momentum');
});

test('runtime exactly dispatches STRATEGY-083 RSI scalping', () => {
  const closes = [...Array(50).fill(100), 99, 98, 97, 96, 95, 96];
  const bars = closes.map((close, timestamp) => ({ timestamp, high: close + 1, low: close - 1, close, volume: 10 }));
  const result = runtime().evaluateStrategy('strategy-engineer', 'trading:research', 'strat_scalp_rsi', {
    instrument: 'TEST', timeframe: '5m', bars, quote: freshQuote(100, 102),
  });
  assert.equal(result.status, 'SIGNAL');
  assert.equal(result.strategyId, 'strat_scalp_rsi');
});
