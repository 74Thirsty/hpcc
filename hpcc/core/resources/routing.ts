import { createHash } from 'node:crypto';
import type { ModelDefinition, ModelModality, ModelRegistry, ModelScope } from './models.ts';
import type { ModelProviderDefinition, ProviderRegistry } from './providers.ts';

export type TaskComplexity = 'LOW' | 'MEDIUM' | 'HIGH';
export type ModelUrgency = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';

export interface ModelRoutingRequest {
  positionId: string;
  jurisdiction: string;
  task: string;
  requiredCapabilities?: readonly string[];
  requiredModalities?: readonly ModelModality[];
  minContextWindow?: number;
  maxInputCostPerMillion?: number;
  complexity?: TaskComplexity;
  urgency?: ModelUrgency;
  maxLatencyMs?: number;
  preferredModelId?: string;
  now?: number;
}

export interface ModelRouteCandidate {
  model: ModelDefinition;
  provider?: ModelProviderDefinition;
  score: number;
  reasons: string[];
}

export interface ModelRoutingDecision {
  routed: boolean;
  decisionId: string;
  task: string;
  scope: ModelScope;
  evaluatedAt: number;
  selected?: ModelRouteCandidate;
  candidates: ModelRouteCandidate[];
  excluded: Array<{ modelId: string; reasons: string[] }>;
  reasons: string[];
  /** Routing is advisory discovery only. The caller must still authorize execution. */
  authorizationRequired: true;
}

export interface ModelRouterOptions {
  models: ModelRegistry;
  providers?: ProviderRegistry;
  routingVersion?: string;
  clock?: () => number;
}

export interface ModelRouter {
  route(request: ModelRoutingRequest): ModelRoutingDecision;
}

const COMPLEXITY_ORDER: Readonly<Record<TaskComplexity, number>> = { LOW: 0, MEDIUM: 1, HIGH: 2 };
const URGENCY_SCORING: Readonly<Record<ModelUrgency, { reliability: number; latency: number }>> = {
  LOW: { reliability: 0, latency: 0 },
  NORMAL: { reliability: 10, latency: 5 },
  HIGH: { reliability: 30, latency: 12 },
  CRITICAL: { reliability: 60, latency: 25 },
};
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finiteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function metadataMetric(metadata: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = metadata?.[key];
  return finiteNumber(value) && value >= 0 ? value : undefined;
}

function candidateReliability(model: ModelDefinition, provider: ModelProviderDefinition | undefined): number {
  const providerReliability = metadataMetric(provider?.metadata, 'reliability');
  if (providerReliability !== undefined && providerReliability <= 1) return providerReliability;
  const modelReliability = metadataMetric(model.metadata, 'reliability');
  if (modelReliability !== undefined && modelReliability <= 1) return modelReliability;
  return 0.5;
}

function candidateLatencyMs(model: ModelDefinition, provider: ModelProviderDefinition | undefined): number | undefined {
  return metadataMetric(provider?.metadata, 'latencyMs') ?? metadataMetric(model.metadata, 'latencyMs');
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(nonEmpty);
}

function validateRequest(request: ModelRoutingRequest): void {
  if (!request || !nonEmpty(request.positionId) || !nonEmpty(request.jurisdiction) || !nonEmpty(request.task)) {
    throw new Error('model routing request requires position, jurisdiction and task');
  }
  if (request.requiredCapabilities !== undefined && !stringArray(request.requiredCapabilities)) {
    throw new Error('invalid required routing capabilities');
  }
  if (request.requiredModalities !== undefined &&
      (!Array.isArray(request.requiredModalities) || request.requiredModalities.some((item) => !['text', 'image', 'audio', 'code', 'tool_use'].includes(item)))) {
    throw new Error('invalid required routing modalities');
  }
  if (request.minContextWindow !== undefined &&
      (!Number.isSafeInteger(request.minContextWindow) || request.minContextWindow < 1)) {
    throw new Error('invalid minimum context window');
  }
  if (request.maxInputCostPerMillion !== undefined &&
      (typeof request.maxInputCostPerMillion !== 'number' || !Number.isFinite(request.maxInputCostPerMillion) || request.maxInputCostPerMillion < 0)) {
    throw new Error('invalid routing cost ceiling');
  }
  if (request.complexity !== undefined && !Object.hasOwn(COMPLEXITY_ORDER, request.complexity)) {
    throw new Error('invalid task complexity');
  }
  if (request.urgency !== undefined && !Object.hasOwn(URGENCY_SCORING, request.urgency)) {
    throw new Error('invalid task urgency');
  }
  if (request.maxLatencyMs !== undefined && (!finiteNumber(request.maxLatencyMs) || request.maxLatencyMs <= 0)) {
    throw new Error('invalid routing latency ceiling');
  }
  if (request.preferredModelId !== undefined && !nonEmpty(request.preferredModelId)) {
    throw new Error('invalid preferred model id');
  }
  if (request.now !== undefined && !Number.isFinite(request.now)) throw new Error('invalid routing timestamp');
}

function modelCost(model: ModelDefinition): number {
  return (model.cost.inputPerMillion ?? 0) + (model.cost.outputPerMillion ?? 0) + (model.cost.request ?? 0);
}

function evaluateCandidate(
  model: ModelDefinition,
  request: ModelRoutingRequest,
  providers: ProviderRegistry | undefined,
): { candidate?: ModelRouteCandidate; reasons: string[] } {
  const reasons: string[] = [];
  const requiredCapabilities = request.requiredCapabilities ?? [];
  const requiredModalities = request.requiredModalities ?? ['text'];
  for (const capability of requiredCapabilities) {
    if (!model.capabilities.includes(capability)) reasons.push(`missing_capability:${capability}`);
  }
  for (const modality of requiredModalities) {
    if (!model.modalities.includes(modality)) reasons.push(`missing_modality:${modality}`);
  }
  if (request.minContextWindow !== undefined && model.contextWindow < request.minContextWindow) {
    reasons.push('context_window_insufficient');
  }
  if (request.maxInputCostPerMillion !== undefined &&
      (model.cost.inputPerMillion === undefined || model.cost.inputPerMillion > request.maxInputCostPerMillion)) {
    reasons.push('input_cost_exceeds_budget');
  }
  let provider: ModelProviderDefinition | undefined;
  if (providers) {
    provider = providers.get(model.providerId) ?? undefined;
    if (!provider) {
      reasons.push('provider_unknown');
    } else if (!provider.modelIds.includes(model.id)) {
      reasons.push('provider_model_mismatch');
    } else if (!providers.isEligible(provider.id, { positionId: request.positionId, jurisdiction: request.jurisdiction })) {
      reasons.push('provider_not_eligible');
    }
  }
  if (request.maxLatencyMs !== undefined) {
    const latencyMs = candidateLatencyMs(model, provider);
    if (latencyMs !== undefined && latencyMs > request.maxLatencyMs) reasons.push('latency_exceeds_budget');
  }
  if (reasons.length > 0) return { reasons };
  const complexity = request.complexity ?? 'MEDIUM';
  const complexityFit = COMPLEXITY_ORDER[complexity];
  let score =
    (request.preferredModelId === model.id ? 1_000 : 0) +
    requiredCapabilities.length * 20 +
    requiredModalities.length * 5 +
    Math.min(model.contextWindow, 1_000_000) / 100_000 +
    complexityFit * 2 -
    modelCost(model);
  if (request.urgency !== undefined) {
    const weights = URGENCY_SCORING[request.urgency];
    score += (candidateReliability(model, provider) - 0.5) * weights.reliability;
    const latencyMs = candidateLatencyMs(model, provider);
    if (latencyMs !== undefined) score -= (latencyMs / 1000) * weights.latency;
  }
  const candidateReasons = [
    'capabilities_satisfied',
    'context_window_satisfied',
    'within_cost_budget',
    ...(request.preferredModelId === model.id ? ['preferred_model'] : []),
    ...(request.urgency === undefined ? [] : [`urgency_${request.urgency.toLowerCase()}`]),
    ...(providers ? ['provider_eligible'] : ['provider_registry_not_configured']),
  ];
  return {
    candidate: { model, ...(provider ? { provider } : {}), score, reasons: candidateReasons },
    reasons,
  };
}

/**
 * Deterministic, default-deny model selection over discovered ACTIVE models.
 * It computes a reproducible routing decision and never invokes a provider or
 * substitutes for HPCC authorization.
 */
export function createModelRouter(options: ModelRouterOptions): ModelRouter {
  if (!options?.models || typeof options.models.list !== 'function') {
    throw new Error('model router requires a model registry');
  }
  const clock = options.clock ?? (() => Date.now());
  const routingVersion = options.routingVersion ?? 'hpcc-model-routing-v1';

  return {
    route(request) {
      validateRequest(request);
      const evaluatedAt = request.now ?? clock();
      const scope = { positionId: request.positionId, jurisdiction: request.jurisdiction };
      const models = options.models.list(scope, {
        ...(request.requiredCapabilities?.[0] === undefined ? {} : {}),
      });
      const candidates: ModelRouteCandidate[] = [];
      const excluded: Array<{ modelId: string; reasons: string[] }> = [];
      for (const model of models) {
        const evaluation = evaluateCandidate(model, request, options.providers);
        if (evaluation.candidate) candidates.push(evaluation.candidate);
        else excluded.push({ modelId: model.id, reasons: evaluation.reasons });
      }
      candidates.sort((left, right) =>
        right.score - left.score ||
        modelCost(left.model) - modelCost(right.model) ||
        left.model.id.localeCompare(right.model.id));
      const selected = candidates[0];
      const reasons = selected
        ? ['route_selected']
        : models.length === 0 ? ['no_active_model_in_scope'] : ['no_eligible_model'];
      const material = JSON.stringify({
        routingVersion,
        task: request.task,
        scope,
        selected: selected?.model.id ?? null,
        candidates: candidates.map((candidate) => [candidate.model.id, candidate.model.version, candidate.score]),
        excluded,
      });
      return {
        routed: selected !== undefined,
        decisionId: createHash('sha256').update(material).digest('hex'),
        task: request.task,
        scope,
        evaluatedAt,
        ...(selected ? { selected } : {}),
        candidates,
        excluded,
        reasons,
        authorizationRequired: true,
      };
    },
  };
}
