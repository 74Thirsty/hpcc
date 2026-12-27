import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingTrendContinuation } from '../core/trading/strategies/swing-trend-continuation.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-trend-continuation.ts';

const makeBars = (closes: number[], volumes?: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: volumes?.[index] ?? 10,
  }));

const quote = { bid: 159, ask: 160, observedAt: 100, maxAge: 50 };

test('STRATEGY-100 emits LONG on close above rising SMA20/SMA50 with ATR exits', () => {
  const closes = Array.from({ length: 60 }, (_, index) => 100 + index);
  const result = detectSwingTrendContinuation(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote },
    110,
  );
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_trend_continuation');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 160);
  assert.equal(result.strength, 0.6);
  assert.equal(result.expectedHoldingPeriod, '2-10d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-100.md');
  assert.equal(result.evidence.last, 159);
  assert.equal(result.evidence.s20, 149.5);
  assert.equal(result.evidence.s50, 134.5);
  assert.equal(result.evidence.atr14, 2);
  assert.equal(result.evidence.rvol, 1);
  assert.equal(result.stop, 147.9);
  assert.equal(result.target, 165);
});

test('STRATEGY-100 declines without SMA alignment and validates malformed data', () => {
  const flat = detectSwingTrendContinuation(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'no_trend');
  assert.equal(flat.evidence?.s20, 100);
  assert.equal(flat.evidence?.s50, 100);

  const short = detectSwingTrendContinuation(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[7] = { ...malformedBars[7], high: 99, low: 100 };
  const malformed = detectSwingTrendContinuation(
    { instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectSwingTrendContinuation(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
