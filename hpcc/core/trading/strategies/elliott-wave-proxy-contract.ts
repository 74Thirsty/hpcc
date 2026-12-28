import type { DetectionContract, DetectionTransition } from '../surveillance.ts';
import { detectElliottWaveAnalysis, type ElliottWaveInput } from './elliott-wave-proxy.ts';
import { createSourceSpecificSurveillanceContract } from './strategy-surveillance-contracts.ts';

const SPEC = {
  strategyId: 'adv_elliott_wave_analysis',
  sourceDocument: 'agent/strategies/STRATEGY-004.md',
  requiredBars: 120,
  requiresQuote: true,
  timeframes: ['1d', '1h', '15m', '5m'],
} as const;

/** Binds the rule-based Elliott wave classifier with structural and Fibonacci validation. */
export const STRATEGY_004_SURVEILLANCE_CONTRACT: DetectionContract = createSourceSpecificSurveillanceContract({
  spec: SPEC,
  version: '1.0.0',
  eventKinds: ['CANDLE'],
  dependencies: ['candle.close', 'quote.mid', 'atr.14'],
  evaluate(event, now): DetectionTransition {
    const payload = event.payload as Record<string, unknown>;
    const input: ElliottWaveInput = {
      instrument: event.instrument,
      timeframe: payload.timeframe as string,
      bars: payload.bars as ElliottWaveInput['bars'],
      quote: payload.quote as ElliottWaveInput['quote'],
    };
    const result = detectElliottWaveAnalysis(input, now);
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
});
