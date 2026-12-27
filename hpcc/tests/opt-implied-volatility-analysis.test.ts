import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImpliedVolatilityAnalysis } from '../core/trading/strategies/opt-implied-volatility-analysis.ts';

const flatBars = Array.from({ length: 25 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));
const volatileBars = Array.from({ length: 25 }, (_, i) => {
  const close = i % 2 === 0 ? 100 : 103;
  return { timestamp: i + 1, high: close + 1, low: close - 1, close, volume: 10 };
});

test('STRATEGY-022 signals rich and cheap IV versus annualized HV20 with ATR risk levels', () => {
  const rich = detectImpliedVolatilityAnalysis({
    instrument: 'SPX', timeframe: '1d', bars: flatBars,
    option: { implied_volatility: 0.1 },
  });
  assert.equal(rich.status, 'SIGNAL');
  assert.equal(rich.strategyId, 'opt_implied_volatility_analysis');
  assert.equal(rich.strategyVersion, '1.0.0');
  if (rich.status !== 'SIGNAL') return;
  assert.equal(rich.direction, 'SHORT');
  assert.equal(rich.entry, 100);
  assert.equal(rich.stop, 102);
  assert.equal(rich.target, 97);
  assert.equal(rich.strength, 0.42);
  assert.equal(rich.evidence.source, 'stratagem:agent/strategies/STRATEGY-022.md');
  assert.equal(rich.evidence.iv, 0.1);
  assert.equal(rich.evidence.hv, 0);
  assert.ok(Math.abs((rich.evidence.spread as number) - 0.1) < 1e-12);

  const cheap = detectImpliedVolatilityAnalysis({
    instrument: 'SPX', timeframe: '1d', bars: volatileBars,
    quote: { mid: 101 },
    option: { iv: 0.01 },
  });
  assert.equal(cheap.status, 'SIGNAL');
  if (cheap.status === 'SIGNAL') {
    assert.equal(cheap.direction, 'LONG');
    assert.equal(cheap.entry, 101);
    assert.ok((cheap.evidence.hv as number) > 0.06);
    assert.ok((cheap.evidence.spread as number) < -0.05);
  }
});

test('STRATEGY-022 declines neutral IV/HV and reports missing IV or HV20', () => {
  const neutral = detectImpliedVolatilityAnalysis({
    instrument: 'SPX', timeframe: '1d', bars: flatBars, option: { iv: 0.03 },
  });
  assert.equal(neutral.status, 'NO_SIGNAL');
  if (neutral.status === 'NO_SIGNAL') {
    assert.equal(neutral.reason, 'iv_hv_neutral');
    assert.equal(neutral.strategyId, 'opt_implied_volatility_analysis');
    assert.equal(neutral.evidence?.spread, 0.03);
    assert.equal(neutral.evidence?.source, 'stratagem:agent/strategies/STRATEGY-022.md');
  }
  const missingIv = detectImpliedVolatilityAnalysis({ instrument: 'SPX', timeframe: '1d', bars: flatBars });
  assert.equal(missingIv.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(missingIv.missingData, ['implied_volatility']);
  const missingHv = detectImpliedVolatilityAnalysis({
    instrument: 'SPX', timeframe: '1d', bars: flatBars.slice(0, 20), option: { iv: 0.1 },
  });
  assert.equal(missingHv.status, 'INSUFFICIENT_DATA');
  if (missingHv.status === 'INSUFFICIENT_DATA') {
    assert.equal(missingHv.reason, 'missing_iv_or_hv');
    assert.deepEqual(missingHv.missingData, ['hv20']);
  }
});
