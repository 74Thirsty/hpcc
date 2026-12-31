import test from 'node:test';
import assert from 'node:assert/strict';
import { SurveillanceEngine } from '../core/trading/surveillance.ts';
import { STRATEGY_004_SURVEILLANCE_CONTRACT } from '../core/trading/strategies/elliott-wave-proxy-contract.ts';

function impulseCloses(): number[] {
  const waypoints: Array<[number, number]> = [
    [0, 102], [5, 104], [10, 100], [20, 110], [30, 105], [45, 125],
    [58, 116], [72, 130], [88, 120], [100, 125], [112, 115], [119, 118],
  ];
  const closes = new Array<number>(120).fill(0);
  for (let segment = 0; segment < waypoints.length - 1; segment += 1) {
    const [startIndex, startPrice] = waypoints[segment];
    const [endIndex, endPrice] = waypoints[segment + 1];
    for (let index = startIndex; index < endIndex; index += 1) {
      closes[index] = startPrice + ((endPrice - startPrice) * (index - startIndex)) / (endIndex - startIndex);
    }
  }
  closes[119] = waypoints.at(-1)![1];
  return closes;
}

test('STRATEGY-004 surveillance triggers on a validated impulse and labels the wave count validated', () => {
  const engine = new SurveillanceEngine({ contracts: [STRATEGY_004_SURVEILLANCE_CONTRACT], maxEvents: 1 });
  const closes = impulseCloses();
  const bars = closes.map((close, index) => ({ timestamp: index, high: close + 1, low: close - 1, close, volume: 100 }));
  const now = Date.now();
  const alerts = engine.ingest({
    id: 'elliott-candle-1', kind: 'CANDLE', instrument: 'TEST', occurredAt: now, receivedAt: now,
    payload: { timeframe: '1d', bars, quote: { bid: closes.at(-1)! - 0.1, ask: closes.at(-1)! + 0.1, observedAt: now, maxAge: 60_000 } },
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].strategyId, 'adv_elliott_wave_analysis');
  assert.equal(alerts[0].executionAuthorized, false);
  assert.equal(alerts[0].evidence.validatedWaveLabel, true);
  assert.equal((alerts[0].evidence.pattern as { kind?: string }).kind, 'IMPULSE');
});
