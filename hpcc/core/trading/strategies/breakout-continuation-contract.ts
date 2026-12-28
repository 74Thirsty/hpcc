import type { DetectionContract, DetectionTransition } from '../surveillance.ts';
import { detectBreakoutContinuation, type BreakoutInput } from './breakout-continuation.ts';
import { createSourceSpecificSurveillanceContract } from './strategy-surveillance-contracts.ts';

const SPEC = {
  strategyId: 'adv_breakout_continuation',
  sourceDocument: 'agent/strategies/STRATEGY-002.md',
  requiredBars: 60,
  requiresQuote: true,
  timeframes: ['1d', '1h', '15m', '5m'],
} as const;

/** Source-grounded surveillance binding for STRATEGY-002; output cannot authorize execution. */
export const STRATEGY_002_SURVEILLANCE_CONTRACT: DetectionContract = createSourceSpecificSurveillanceContract({
  spec: SPEC,
  version: '1.0.0',
  eventKinds: ['CANDLE'],
  dependencies: ['candle.close', 'quote.mid', 'atr.14'],
  evaluate(event, now): DetectionTransition {
    const payload = event.payload as Record<string, unknown>;
    const input: BreakoutInput = {
      instrument: event.instrument,
      timeframe: payload.timeframe as string,
      bars: payload.bars as BreakoutInput['bars'],
      quote: payload.quote as BreakoutInput['quote'],
    };
    const result = detectBreakoutContinuation(input, now);
    if (result.status === 'SIGNAL') return {
      state: 'TRIGGERED', reason: 'breakout_continuation_retest_hold',
      evidence: { detectorResult: result, sourceEventId: event.id, provenance: result.evidence.source },
    };
    return {
      state: result.status === 'NO_SIGNAL' ? 'MONITORING' : 'DORMANT',
      reason: result.reason,
      evidence: { status: result.status, sourceEventId: event.id },
    };
  },
});
