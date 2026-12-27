import test from 'node:test';
import assert from 'node:assert/strict';
import { detectScalpVolumeSpike } from '../core/trading/strategies/strat-scalp-volume-spike.ts';
import type { ScalpVolumeSpikeInput, StrategyBar } from '../core/trading/strategies/strat-scalp-volume-spike.ts';

const makeBars = (closes: number[], volumes?: number[]): StrategyBar[] =>
  closes.map((close, index) => ({
    timestamp: index * 60_000,
    high: close + 1,
    low: close - 1,
    close,
    volume: volumes?.[index] ?? 10,
  }));

const quote = { bid: 101, ask: 103, mid: 102, observedAt: 100, maxAge: 50 };

test('STRATEGY-086 emits LONG volume-spike scalp with ATR exits', () => {
  const closes = [...Array(44).fill(100), 102];
  const volumes = [...Array(44).fill(10), 30];
  const input: ScalpVolumeSpikeInput = { instrument: 'TEST', timeframe: '5m', bars: makeBars(closes, volumes), quote };
  const result = detectScalpVolumeSpike(input, 110);
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'strat_scalp_volume_spike');
  assert.equal(result.strategyVersion, '1.0.0');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.entry, 102);
  const atr = 29 / 14;
  assert.ok(Math.abs(result.stop - (102 - atr * 0.9)) < 1e-9);
  assert.ok(Math.abs(result.target - (102 + atr * 1.2)) < 1e-9);
  assert.equal(result.strength, 0.75);
  assert.equal(result.expectedHoldingPeriod, '5-30m');
  assert.equal(result.evidence.source, 'stratagem:agent/strategies/STRATEGY-086.md');
  assert.equal(result.evidence.relativeVolume, 3);
});

test('STRATEGY-086 declines without a volume spike and on malformed/missing data', () => {
  const closes = [...Array(44).fill(100), 102];
  const flatVolume = detectScalpVolumeSpike({ instrument: 'TEST', timeframe: '5m', bars: makeBars(closes), quote }, 110);
  assert.equal(flatVolume.status, 'NO_SIGNAL');
  assert.equal(flatVolume.reason, 'no_volume_spike');

  const short = detectScalpVolumeSpike({ instrument: 'TEST', timeframe: '5m', bars: makeBars(closes.slice(0, 39)), quote }, 110);
  assert.equal(short.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(short.missingData, ['bars']);

  const missingVolume = detectScalpVolumeSpike(
    { instrument: 'TEST', timeframe: '5m', bars: makeBars(closes).map(({ volume: _volume, ...bar }) => bar), quote },
    110,
  );
  assert.equal(missingVolume.status, 'INSUFFICIENT_DATA');
  assert.equal(missingVolume.reason, 'missing_volume_or_close');
  assert.ok(missingVolume.missingData?.includes('volume'));

  const malformedBars = makeBars(closes);
  malformedBars[5] = { ...malformedBars[5], high: 90, low: 100 };
  const malformed = detectScalpVolumeSpike({ instrument: 'TEST', timeframe: '5m', bars: malformedBars, quote }, 110);
  assert.equal(malformed.status, 'INSUFFICIENT_DATA');
  assert.equal(malformed.reason, 'malformed_market_data');

  const stale = detectScalpVolumeSpike({ instrument: 'TEST', timeframe: '5m', bars: makeBars(closes), quote }, 200);
  assert.equal(stale.status, 'INSUFFICIENT_DATA');
  assert.equal(stale.reason, 'stale_quote');
});
