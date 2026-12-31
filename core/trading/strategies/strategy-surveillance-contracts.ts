import type { DetectionContract, DetectionTransition, MarketEventKind, SurveillanceEvent } from '../surveillance.ts';
import {
  STRATEGY_SURVEILLANCE_SPECS,
  type StrategySurveillanceSpec,
} from './strategy-surveillance-specs.ts';

interface GateResult {
  transition?: DetectionTransition;
  quoteAgeMs?: number;
}

/** Minimum strategy-specific metadata required to gate a surveillance event. */
export interface SourceSpecificContractSpec {
  strategyId: string;
  sourceDocument: string;
  requiredBars: number;
  requiresQuote: boolean;
  timeframes: readonly string[];
}

const quoteValue = (quote: Record<string, unknown>): number | undefined => {
  for (const key of ['mid', 'last', 'price', 'bid', 'ask'] as const) {
    const value = quote[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
};

/**
 * Strategy-specific applicability and data gates. Each gate is derived from the
 * strategy's authoritative document: required bars, suitable timeframes and quote need.
 */
function gate(spec: SourceSpecificContractSpec, event: SurveillanceEvent, now: number): GateResult {
  const payload = event.payload as Record<string, unknown>;
  const bars = payload.bars;
  const timeframe = payload.timeframe;
  if (!Array.isArray(bars) || typeof timeframe !== 'string' || timeframe.trim() === '') {
    return {
      transition: {
        state: 'DORMANT',
        reason: 'invalid_market_payload',
        evidence: { strategyId: spec.strategyId, sourceDocument: spec.sourceDocument, sourceEventId: event.id },
      },
    };
  }
  if (spec.timeframes.length > 0 && !spec.timeframes.includes(timeframe)) {
    return {
      transition: {
        state: 'DORMANT',
        reason: 'unsupported_timeframe',
        evidence: {
          strategyId: spec.strategyId, sourceDocument: spec.sourceDocument,
          timeframe, suitableTimeframes: spec.timeframes, sourceEventId: event.id,
        },
      },
    };
  }
  if (bars.length < spec.requiredBars) {
    return {
      transition: {
        state: 'DORMANT',
        reason: 'insufficient_bars',
        evidence: {
          strategyId: spec.strategyId, sourceDocument: spec.sourceDocument,
          requiredBars: spec.requiredBars, barCount: bars.length, timeframe, sourceEventId: event.id,
        },
      },
    };
  }
  let quoteAgeMs: number | undefined;
  if (spec.requiresQuote) {
    const quote = payload.quote;
    if (!quote || typeof quote !== 'object' || Array.isArray(quote)) {
      return {
        transition: {
          state: 'DORMANT',
          reason: 'missing_quote',
          evidence: { strategyId: spec.strategyId, sourceDocument: spec.sourceDocument, sourceEventId: event.id },
        },
      };
    }
    const record = quote as Record<string, unknown>;
    const observedAt = record.observedAt;
    const maxAge = record.maxAge;
    if (typeof observedAt === 'number' && typeof maxAge === 'number' && Number.isFinite(observedAt) && Number.isFinite(maxAge)) {
      quoteAgeMs = now - observedAt;
      if (maxAge < 0 || quoteAgeMs < 0 || quoteAgeMs > maxAge) {
        return {
          transition: {
            state: 'DORMANT',
            reason: 'stale_quote',
            evidence: {
              strategyId: spec.strategyId, sourceDocument: spec.sourceDocument,
              quoteAgeMs, maxAge, sourceEventId: event.id,
            },
          },
        };
      }
    }
    if (quoteValue(record) === undefined) {
      return {
        transition: {
          state: 'DORMANT',
          reason: 'invalid_quote',
          evidence: { strategyId: spec.strategyId, sourceDocument: spec.sourceDocument, sourceEventId: event.id },
        },
      };
    }
  }
  return { quoteAgeMs };
}

function toTransition(
  spec: SourceSpecificContractSpec,
  event: SurveillanceEvent,
  result: unknown,
  quoteAgeMs: number | undefined,
): DetectionTransition {
  const base = {
    strategyId: spec.strategyId,
    sourceDocument: spec.sourceDocument,
    sourceEventId: event.id,
    ...(quoteAgeMs === undefined ? {} : { quoteAgeMs }),
  };
  if (typeof result !== 'object' || result === null) {
    return { state: 'DORMANT', reason: 'invalid_detector_result', evidence: base };
  }
  const value = result as { status?: unknown; reason?: unknown; evidence?: unknown };
  const status = typeof value.status === 'string' ? value.status : 'UNKNOWN';
  const detectorReason = typeof value.reason === 'string' && value.reason.trim() !== '' ? value.reason : undefined;
  const evidence = { ...base, detectorStatus: status, ...(value.evidence === undefined ? {} : { detectorEvidence: value.evidence }) };
  if (status === 'SIGNAL') {
    return {
      state: 'TRIGGERED',
      reason: detectorReason ?? `${spec.strategyId}_signal`,
      evidence,
    };
  }
  if (status === 'NO_SIGNAL') {
    return { state: 'MONITORING', reason: detectorReason ?? 'no_signal', evidence };
  }
  if (status === 'INSUFFICIENT_DATA') {
    return { state: 'DORMANT', reason: detectorReason ?? 'insufficient_data', evidence };
  }
  if (status === 'INAPPLICABLE') {
    return { state: 'DORMANT', reason: detectorReason ?? 'inapplicable', evidence };
  }
  return { state: 'DORMANT', reason: detectorReason ?? `detector_${status.toLowerCase()}`, evidence };
}

/**
 * Wraps a hand-written detector evaluator with the same source-specific applicability
 * gates and detector-error containment used by specification-driven contracts.
 */
export function createSourceSpecificSurveillanceContract(options: {
  spec: SourceSpecificContractSpec;
  version: string;
  eventKinds: readonly MarketEventKind[];
  dependencies: readonly string[];
  evaluate: (event: SurveillanceEvent, now: number, quoteAgeMs: number | undefined) => DetectionTransition;
}): DetectionContract {
  return {
    strategyId: options.spec.strategyId,
    version: options.version,
    eventKinds: options.eventKinds,
    dependencies: options.dependencies,
    evaluate(event) {
      const now = event.occurredAt;
      const gated = gate(options.spec, event, now);
      if (gated.transition) return gated.transition;
      try {
        return options.evaluate(event, now, gated.quoteAgeMs);
      } catch {
        return {
          state: 'DORMANT',
          reason: 'detector_error',
          evidence: {
            strategyId: options.spec.strategyId,
            sourceDocument: options.spec.sourceDocument,
            sourceEventId: event.id,
          },
        };
      }
    },
  };
}

/** Builds one strategy-specific surveillance contract from its authoritative specification. */
export function createStrategySurveillanceContract(
  spec: StrategySurveillanceSpec,
  detector: StrategySurveillanceSpec['detector'] = spec.detector,
): DetectionContract {
  return {
    strategyId: spec.strategyId,
    version: '1.0.0',
    eventKinds: spec.eventKinds,
    dependencies: spec.dependencies,
    evaluate(event) {
      const now = event.occurredAt;
      const gated = gate(spec, event, now);
      if (gated.transition) return gated.transition;
      let result: unknown;
      try {
        result = detector({
          ...(event.payload as Record<string, unknown>),
          instrument: event.instrument,
          ...((event.payload as Record<string, unknown>).quote && !((event.payload as Record<string, unknown>).quoteQuality)
            ? { quoteQuality: (event.payload as Record<string, unknown>).quote }
            : {}),
        }, now);
      } catch {
        return {
          state: 'DORMANT',
          reason: 'detector_error',
          evidence: { strategyId: spec.strategyId, sourceDocument: spec.sourceDocument, sourceEventId: event.id },
        };
      }
      return toTransition(spec, event, result, gated.quoteAgeMs);
    },
  };
}

/** Strategy-specific surveillance contracts for every strategy without a hand-written contract. */
export const SPECIFIC_STRATEGY_SURVEILLANCE_CONTRACTS: readonly DetectionContract[] = Object.freeze(
  STRATEGY_SURVEILLANCE_SPECS.map((spec) => createStrategySurveillanceContract(spec)),
);
