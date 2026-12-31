import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSwingMeanReversion } from '../core/trading/strategies/swing-mean-reversion.ts';
import type { StrategyBar } from '../core/trading/strategies/swing-mean-reversion.ts';

const makeBars = (closes: number[], volumes?: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: volumes?.[index] ?? 10,
  }));

const quote = { bid: 89, ask: 90, observedAt: 100, maxAge: 50 };

test('STRATEGY-097 emits LONG on a downside extension below SMA20 with SMA20 target', () => {
  const closes = [...Array(59).fill(100), 90];
  const volumes = [...Array(59).fill(10), 30];
  const result = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(closes, volumes), quote },
    110,
  );
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'swing_mean_reversion');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 90);
  assert.equal(result.target, 99.5);
  assert.equal(result.strength, 0.5);
  assert.equal(result.expectedHoldingPeriod, '2-10d');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-097.md');
  assert.equal(result.evidence.last, 90);
  assert.equal(result.evidence.s20, 99.5);
  assert.ok(Math.abs(Number(result.evidence.dist) - (90 - 99.5) / 99.5) < 1e-12);
  assert.equal(result.evidence.rvol, 3);
  const atr = 37 / 14;
  assert.ok(Math.abs(result.stop - (90 - atr * 1.5)) < 1e-9);
});

test('STRATEGY-097 declines on insufficient extension or unfavorable target and validates malformed data', () => {
  const flat = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    110,
  );
  assert.equal(flat.status, 'NO_SIGNAL');
  assert.equal(flat.reason, 'insufficient_extension');

  const closes = [...Array(59).fill(100), 90];
  const badTarget = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(closes), quote: { bid: 89, ask: 100 } },
    110,
  );
  assert.equal(badTarget.status, 'NO_SIGNAL');
  assert.equal(badTarget.reason, 'target_not_favorable');

  const short = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(59).fill(100)), quote },
    110,
  );
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.equal(short.reason, 'insufficient_bars');
  assert.deepEqual(short.missingData, ['bars']);

  const malformedBars = makeBars(Array(60).fill(100));
  malformedBars[5] = { ...malformedBars[5], high: 99, low: 101 };
  const malformed = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: malformedBars, quote },
    110,
  );
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectSwingMeanReversion(
    { instrument: 'TEST', timeframe: '1d', bars: makeBars(Array(60).fill(100)), quote },
    500,
  );
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
