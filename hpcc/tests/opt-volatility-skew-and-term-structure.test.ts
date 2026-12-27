import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVolatilitySkewAndTermStructure } from '../core/trading/strategies/opt-volatility-skew-and-term-structure.ts';

const bars = Array.from({ length: 20 }, (_, i) => ({ timestamp: i + 1, high: 101, low: 99, close: 100, volume: 10 }));

test('STRATEGY-028 evaluates explicit skew/term structure and derives them from an option chain', () => {
  const explicit = detectVolatilitySkewAndTermStructure({
    instrument: 'SPX', timeframe: '1d', bars,
    option: { skew: 0.08, term_structure_slope: -0.03 },
  });
  assert.equal(explicit.status, 'NO_SIGNAL');
  assert.equal(explicit.strategyId, 'opt_volatility_skew_and_term_structure');
  assert.equal(explicit.strategyVersion, '1.0.0');
  assert.equal(explicit.reason, 'skew_term_structure_non_directional');
  assert.equal('direction' in explicit, false);
  assert.equal(explicit.evidence?.source, 'stratagem:agent/strategies/STRATEGY-028.md');
  assert.equal(explicit.evidence?.skew, 0.08);
  assert.equal(explicit.evidence?.termStructureSlope, -0.03);
  assert.equal(explicit.evidence?.skewRegime, 'put_skew');
  assert.equal(explicit.evidence?.termRegime, 'backwardation');
  assert.equal(explicit.evidence?.chainUsed, false);

  const chain = detectVolatilitySkewAndTermStructure({
    instrument: 'SPX', timeframe: '1d', bars,
    quote: { mid: 100 },
    optionChain: [
      { strike: 90, expiryDays: 30, iv: 0.35, type: 'put' },
      { strike: 95, expiryDays: 30, iv: 0.3, type: 'put' },
      { strike: 105, expiryDays: 30, iv: 0.25, type: 'call' },
      { strike: 110, expiryDays: 30, iv: 0.22, type: 'call' },
      { strike: 100, expiryDays: 60, iv: 0.28, type: 'call' },
      { strike: 95, expiryDays: 60, iv: 0.32, type: 'put' },
    ],
  });
  assert.equal(chain.status, 'NO_SIGNAL');
  if (chain.status !== 'NO_SIGNAL') return;
  assert.equal(chain.evidence?.chainUsed, true);
  assert.equal(chain.evidence?.chainQuotes, 6);
  assert.equal(chain.evidence?.chainExpiries, 2);
  assert.ok(Math.abs((chain.evidence?.skew as number) - 0.09) < 1e-9);
  assert.ok(Math.abs((chain.evidence?.termStructureSlope as number) - 0.02) < 1e-9);
  assert.equal(chain.evidence?.skewRegime, 'put_skew');
  assert.equal(chain.evidence?.termRegime, 'contango');
});

test('STRATEGY-028 reports missing and malformed skew/term-structure inputs', () => {
  const missing = detectVolatilitySkewAndTermStructure({ instrument: 'SPX', timeframe: '1d', bars });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.equal(missing.strategyId, 'opt_volatility_skew_and_term_structure');
  assert.equal(missing.reason, 'missing_skew_or_term_structure');
  assert.deepEqual(missing.missingData, ['iv_skew', 'term_structure']);
  if (missing.status === 'INSUFFICIENT_DATA') assert.equal(missing.evidence?.source, 'stratagem:agent/strategies/STRATEGY-028.md');

  const malformedChain = detectVolatilitySkewAndTermStructure({
    instrument: 'SPX', timeframe: '1d', bars,
    optionChain: [
      { strike: 100, expiryDays: 30, iv: Number.NaN, type: 'call' },
      { strike: 95, expiryDays: 0, iv: 0.3, type: 'put' },
    ],
  });
  assert.equal(malformedChain.status, 'INSUFFICIENT_DATA');
  if (malformedChain.status === 'INSUFFICIENT_DATA') assert.equal(malformedChain.evidence?.optionChainQuotes, 0);

  const shortBars = detectVolatilitySkewAndTermStructure({
    instrument: 'SPX', timeframe: '1d', bars: bars.slice(0, 10),
    option: { skew: 0.08 },
  });
  assert.equal(shortBars.status, 'INSUFFICIENT_DATA');
  if (shortBars.status === 'INSUFFICIENT_DATA') assert.deepEqual(shortBars.missingData, ['bars']);
});
