import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIvRankPercentile } from '../core/trading/strategies/iv-rank-percentile.ts';

const bars = Array.from({ length: 60 }, (_, i) => ({
  timestamp: i, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 1,
}));

test('STRATEGY-023 classifies low IV rank as LONG and high IV rank as SHORT', () => {
  const low = detectIvRankPercentile({ instrument: 'TEST', timeframe: '1d', bars, ivSeries: [0.1, 0.2, 0.3], currentIv: 0.1 });
  const high = detectIvRankPercentile({ instrument: 'TEST', timeframe: '1d', bars, ivSeries: [0.1, 0.2, 0.3], currentIv: 0.3 });
  assert.equal(low.status, 'SIGNAL');
  assert.equal(low.direction, 'LONG');
  assert.equal(high.status, 'SIGNAL');
  assert.equal(high.direction, 'SHORT');
});

test('STRATEGY-023 declines neutral rank and missing IV data', () => {
  const neutral = detectIvRankPercentile({ instrument: 'TEST', timeframe: '1d', bars, ivSeries: [0.1, 0.2, 0.3], currentIv: 0.2 });
  const missing = detectIvRankPercentile({ instrument: 'TEST', timeframe: '1d', bars });
  assert.equal(neutral.status, 'NO_SIGNAL');
  assert.equal(neutral.reason, 'iv_rank_neutral');
  assert.equal(missing.status, 'NO_SIGNAL');
  assert.equal(missing.reason, 'missing_option_iv');
});
