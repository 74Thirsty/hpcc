import type { DetectionContract, SurveillanceEvent } from '../surveillance.ts';
import { detectBreakoutContinuation, type BreakoutInput } from './breakout-continuation.ts';

function asInput(event: SurveillanceEvent): BreakoutInput | undefined {
  const { timeframe, bars, quote } = event.payload;
  if (typeof timeframe !== 'string' || !Array.isArray(bars) || !quote || typeof quote !== 'object') return undefined;
  return { instrument: event.instrument, timeframe, bars: bars as BreakoutInput['bars'], quote: quote as BreakoutInput['quote'] };
}

/** Source-grounded surveillance binding for STRATEGY-002; output cannot authorize execution. */
export const STRATEGY_002_SURVEILLANCE_CONTRACT: DetectionContract = {
  strategyId: 'adv_breakout_continuation', version: '1.0.0', eventKinds: ['CANDLE'],
  dependencies: ['candle.close', 'quote.mid', 'atr.14'],
  evaluate(event) {
    const input = asInput(event);
    if (!input) return { state: 'DORMANT', reason: 'invalid_market_payload', evidence: { eventId: event.id } };
    const result = detectBreakoutContinuation(input, event.occurredAt);
    if (result.status === 'SIGNAL') return {
      state: 'TRIGGERED', reason: 'breakout_continuation_retest_hold',
      evidence: { detectorResult: result, sourceEventId: event.id, provenance: result.evidence.source },
    };
    return { state: result.status === 'NO_SIGNAL' ? 'MONITORING' : 'DORMANT', reason: result.reason, evidence: { status: result.status, sourceEventId: event.id } };
  },
};
