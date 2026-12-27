import type { DetectionContract, SurveillanceEvent } from '../surveillance.ts';
import { detectElliottWaveAnalysis, type ElliottWaveInput } from './elliott-wave-proxy.ts';

function asInput(event: SurveillanceEvent): ElliottWaveInput | undefined {
  const { timeframe, bars, quote } = event.payload;
  if (typeof timeframe !== 'string' || !Array.isArray(bars) || !quote || typeof quote !== 'object') return undefined;
  return { instrument: event.instrument, timeframe, bars: bars as ElliottWaveInput['bars'], quote: quote as ElliottWaveInput['quote'] };
}

/** Binds the rule-based Elliott wave classifier with structural and Fibonacci validation. */
export const STRATEGY_004_SURVEILLANCE_CONTRACT: DetectionContract = {
  strategyId: 'adv_elliott_wave_analysis', version: '1.0.0', eventKinds: ['CANDLE'],
  dependencies: ['candle.close', 'quote.mid', 'atr.14'],
  evaluate(event) {
    const input = asInput(event);
    if (!input) return { state: 'DORMANT', reason: 'invalid_market_payload', evidence: { eventId: event.id } };
    const result = detectElliottWaveAnalysis(input, event.occurredAt);
    if (result.status === 'SIGNAL') return {
      state: 'TRIGGERED', reason: 'validated_elliott_wave_pattern',
      evidence: {
        detectorResult: result, sourceEventId: event.id, provenance: result.evidence.source,
        validatedWaveLabel: true, pattern: result.evidence.pattern,
      },
    };
    return {
      state: result.status === 'NO_SIGNAL' ? 'MONITORING' : 'DORMANT',
      reason: result.reason,
      evidence: { status: result.status, sourceEventId: event.id, validatedWaveLabel: false },
    };
  },
};
