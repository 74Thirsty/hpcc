import test from 'node:test';
import assert from 'node:assert/strict';
import { detectShortHorizonMeanReversion } from '../core/trading/strategies/short-horizon-mean-reversion-scalper-048.ts';

test('STRATEGY-048 detects lower Bollinger and RSI extreme with favorable mean target', () => {
  const closes = Array.from({ length: 30 }, (_, i) => i < 29 ? 100 : 90);
  const bars = closes.map((close) => ({ high: close + 1, low: close - 1, close, volume: 1 }));
  const result = detectShortHorizonMeanReversion({ bars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 90, bid: 89 } });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.strategyId, 'scalp_mean_reversion');
  assert.equal(result.signal_direction, 'LONG');
  assert.equal(result.target, result.supporting_evidence[0].bb.mid);
  assert.equal(result.proposed_entry, 90);
});

test('STRATEGY-048 declines a neutral close and fewer than 20 bars', () => {
  const neutralCloses = Array.from({ length: 30 }, (_, i) => 100 + (i % 2) * 0.5);
  const neutral = neutralCloses.map((close) => ({ high: close + 1, low: close - 1, close, volume: 1 }));
  const noExtreme = detectShortHorizonMeanReversion({
    bars: neutral, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 100.6, bid: 100.4 },
  });
  assert.equal(noExtreme.status, 'NO_SIGNAL');
  assert.equal(noExtreme.reason, 'no_mean_reversion_extreme');

  const shortBars = neutral.slice(0, 19);
  const short = detectShortHorizonMeanReversion({
    bars: shortBars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 100.6, bid: 100.4 },
  });
  assert.equal(short.status, 'NO_SIGNAL');
  assert.equal(short.reason, 'missing_features');
});

test('STRATEGY-048 signals on the exact 20-bar Bollinger boundary', () => {
  const closes = [...Array.from({ length: 19 }, () => 100), 90];
  const bars = closes.map((close) => ({ high: close + 1, low: close - 1, close, volume: 1 }));
  const result = detectShortHorizonMeanReversion({
    bars, instrument: 'TEST', timeframe: '5m', quoteQuality: { ask: 90, bid: 89 },
  });
  assert.equal(result.status, 'SIGNAL');
  if (result.status !== 'SIGNAL') return;
  assert.equal(result.signal_direction, 'LONG');
  assert.equal(result.supporting_evidence[0].last <= result.supporting_evidence[0].bb.lower, true);
});
