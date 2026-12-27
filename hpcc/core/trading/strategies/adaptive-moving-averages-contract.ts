import type { DetectionContract, SurveillanceEvent } from '../surveillance.ts';
import { detectAdaptiveMovingAverages, type AdaptiveInput } from './adaptive-moving-averages.ts';

function asInput(event: SurveillanceEvent): AdaptiveInput | undefined {
  const { timeframe, bars, quote } = event.payload;
  if (typeof timeframe !== 'string' || !Array.isArray(bars) || !quote || typeof quote !== 'object') return undefined;
  return { instrument: event.instrument, timeframe, bars: bars as AdaptiveInput['bars'], quote: quote as AdaptiveInput['quote'] };
}

/** Canonical surveillance adapter; produces observations only, never execution authority. */
export const STRATEGY_001_SURVEILLANCE_CONTRACT: DetectionContract = {
  strategyId: 'adv_adaptive_moving_averages', version: '1.0.0', eventKinds: ['CANDLE'], dependencies: ['candle.close', 'quote.mid', 'atr.14', 'kama.10.2.30'],
  evaluate(event) {
    const input = asInput(event);
    if (!input) return { state: 'DORMANT', reason: 'invalid_market_payload', evidence: { eventId: event.id } };
    const result = detectAdaptiveMovingAverages(input, event.occurredAt);
    if (result.status === 'SIGNAL') return {
      state: 'TRIGGERED', reason: 'adaptive_moving_average_alignment',
      evidence: { detectorResult: result, sourceEventId: event.id, provenance: result.evidence.source },
    };
    return { state: result.status === 'NO_SIGNAL' ? 'MONITORING' : 'DORMANT', reason: result.reason, evidence: { status: result.status, sourceEventId: event.id } };
  },
};
