import type { DetectionContract, DetectionTransition } from '../surveillance.ts';
import { detectAdaptiveMovingAverages, type AdaptiveInput } from './adaptive-moving-averages.ts';
import { createSourceSpecificSurveillanceContract } from './strategy-surveillance-contracts.ts';

const SPEC = {
  strategyId: 'adv_adaptive_moving_averages',
  sourceDocument: 'agent/strategies/STRATEGY-001.md',
  requiredBars: 60,
  requiresQuote: true,
  timeframes: ['1d', '1h', '15m', '5m'],
} as const;

/** Canonical surveillance adapter; produces observations only, never execution authority. */
export const STRATEGY_001_SURVEILLANCE_CONTRACT: DetectionContract = createSourceSpecificSurveillanceContract({
  spec: SPEC,
  version: '1.0.0',
  eventKinds: ['CANDLE'],
  dependencies: ['candle.close', 'quote.mid', 'atr.14', 'kama.10.2.30'],
  evaluate(event, now): DetectionTransition {
    const payload = event.payload as Record<string, unknown>;
    const input: AdaptiveInput = {
      instrument: event.instrument,
      timeframe: payload.timeframe as string,
      bars: payload.bars as AdaptiveInput['bars'],
      quote: payload.quote as AdaptiveInput['quote'],
    };
    const result = detectAdaptiveMovingAverages(input, now);
    if (result.status === 'SIGNAL') return {
      state: 'TRIGGERED', reason: 'adaptive_moving_average_alignment',
      evidence: { detectorResult: result, sourceEventId: event.id, provenance: result.evidence.source },
    };
    return {
      state: result.status === 'NO_SIGNAL' ? 'MONITORING' : 'DORMANT',
      reason: result.reason,
      evidence: { status: result.status, sourceEventId: event.id },
    };
  },
});
