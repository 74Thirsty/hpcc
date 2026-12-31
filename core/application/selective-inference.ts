import { createHash } from 'node:crypto';
import type { ProgressiveAssignment } from '../context/validation.ts';
import type { ProgressiveCompiledContext } from '../context/progressive-loader.ts';
import type { ContextManifest } from '../context/manifest.ts';
import type { StrategyAlertRecord } from './domain-services.ts';
import type { ModelModality } from '../resources/models.ts';
import type {
  ModelRoutingDecision,
  ModelRoutingRequest,
  ModelUrgency,
  TaskComplexity,
} from '../resources/routing.ts';
import type { ModelInferenceResult, ProviderMessage } from '../../adapters/providers/adapter.ts';

export type SelectiveInferencePath =
  | 'DETERMINISTIC'
  | 'SELECTIVE_INFERENCE'
  | 'SELECTIVE_INFERENCE_FAILED'
  | 'NOT_QUALIFIED'
  | 'DENIED'
  | 'NOT_ROUTED';

export interface SelectiveInferenceRequest {
  positionId: string;
  jurisdiction: string;
  alertId: string;
  task: string;
  assignmentId?: string;
  tokenBudget?: number;
  requiredSourceIds?: readonly string[];
  taskTags?: readonly string[];
  deterministic?: boolean;
  requiresInference?: boolean;
  requiredCapabilities?: readonly string[];
  requiredModalities?: readonly ModelModality[];
  minContextWindow?: number;
  maxInputCostPerMillion?: number;
  complexity?: TaskComplexity;
  urgency?: ModelUrgency;
  maxLatencyMs?: number;
  preferredModelId?: string;
  maxOutputTokens?: number;
  temperature?: number;
  correlationId?: string;
  timeoutMs?: number;
  messages?: readonly ProviderMessage[];
  allowFallback?: boolean;
  now?: number;
}

export interface SelectiveInferenceAttempt {
  modelId: string;
  providerId: string;
  allowed: boolean;
  completed: boolean;
  decisionId: string;
  outcome: 'COMPLETED' | 'DENIED' | 'FAILED' | 'TIMEOUT';
  reasons: readonly string[];
  error?: string;
}

export interface SelectiveInferenceContext {
  assignmentId: string;
  manifestId: string;
  textDigest: string;
  includedSourceIds: readonly string[];
  excludedSources: ReadonlyArray<{ id: string; reason: string; detail?: string }>;
  totalTokens: number;
  manifest: ContextManifest;
}

export interface SelectiveInferenceInvocation {
  modelId: string;
  providerId: string;
  allowed: boolean;
  completed: boolean;
  decisionId: string;
  outcome: SelectiveInferenceAttempt['outcome'];
  reasons: readonly string[];
  content?: string;
  result?: ModelInferenceResult;
  error?: string;
}

export interface SelectiveInferenceResult {
  handled: boolean;
  path: SelectiveInferencePath;
  decisionId: string;
  alertId: string;
  executionAuthorized: false;
  reasons: string[];
  context?: SelectiveInferenceContext;
  routing?: ModelRoutingDecision;
  invocation?: SelectiveInferenceInvocation;
  attempts: SelectiveInferenceAttempt[];
}

export interface SelectiveInferenceAuditEvent {
  type: 'selective_inference';
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  alertId: string;
  strategyId?: string;
  instrument?: string;
  decisionId: string;
  path: SelectiveInferencePath;
  handled: boolean;
  executionAuthorized: false;
  occurredAt: number;
  reasons: readonly string[];
  contextAssignmentId?: string;
  contextManifestId?: string;
  includedSourceIds: readonly string[];
  excludedSources: ReadonlyArray<{ id: string; reason: string; detail?: string }>;
  routingDecisionId?: string;
  selectedModelId?: string;
  fallbackUsed: boolean;
  attempts: readonly SelectiveInferenceAttempt[];
}

export interface SelectiveModelInvocationRequest {
  positionId: string;
  jurisdiction: string;
  providerId: string;
  modelId: string;
  messages: readonly ProviderMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  correlationId?: string;
  timeoutMs?: number;
  now?: number;
}

export interface SelectiveModelInvocationResult {
  allowed: boolean;
  completed: boolean;
  decisionId: string;
  reasons: readonly string[];
  result?: ModelInferenceResult;
  error?: string;
}

export interface SelectiveInferenceDependencies {
  tenantId: string;
  authorize: (capability: string, now: number) => {
    allowed: boolean;
    decisionId: string;
    reasons: readonly string[];
  };
  getAlert?: (alertId: string) => Promise<StrategyAlertRecord | null>;
  compileContext: (assignment: ProgressiveAssignment) => ProgressiveCompiledContext;
  routeModel?: (request: ModelRoutingRequest) => ModelRoutingDecision;
  hasProviderRegistry: boolean;
  invokeModel?: (request: SelectiveModelInvocationRequest) => Promise<SelectiveModelInvocationResult>;
  clock?: () => number;
  audit?: (event: SelectiveInferenceAuditEvent) => void;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonEmpty);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const COMPLEXITIES = new Set<TaskComplexity>(['LOW', 'MEDIUM', 'HIGH']);
const URGENCIES = new Set<ModelUrgency>(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']);
const MODALITIES = new Set<ModelModality>(['text', 'image', 'audio', 'code', 'tool_use']);

function validateRequest(request: SelectiveInferenceRequest): void {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('selective inference request is required');
  }
  if (!nonEmpty(request.positionId) || !nonEmpty(request.jurisdiction) ||
      !nonEmpty(request.alertId) || !nonEmpty(request.task)) {
    throw new Error('selective inference requires position, jurisdiction, alert and task');
  }
  if (request.assignmentId !== undefined && !nonEmpty(request.assignmentId)) {
    throw new Error('invalid selective inference assignment id');
  }
  if (request.tokenBudget !== undefined && (!Number.isInteger(request.tokenBudget) || request.tokenBudget < 1)) {
    throw new Error('invalid selective inference token budget');
  }
  if (request.requiredSourceIds !== undefined && !stringArray(request.requiredSourceIds)) {
    throw new Error('invalid selective inference required source ids');
  }
  if (request.taskTags !== undefined && !stringArray(request.taskTags)) {
    throw new Error('invalid selective inference task tags');
  }
  if (request.deterministic !== undefined && typeof request.deterministic !== 'boolean') {
    throw new Error('invalid selective inference deterministic flag');
  }
  if (request.requiresInference !== undefined && typeof request.requiresInference !== 'boolean') {
    throw new Error('invalid selective inference requiresInference flag');
  }
  if (request.requiredCapabilities !== undefined && !stringArray(request.requiredCapabilities)) {
    throw new Error('invalid selective inference required capabilities');
  }
  if (request.requiredModalities !== undefined &&
      (!Array.isArray(request.requiredModalities) ||
        request.requiredModalities.some((modality) => !MODALITIES.has(modality)))) {
    throw new Error('invalid selective inference required modalities');
  }
  if (request.minContextWindow !== undefined &&
      (!Number.isSafeInteger(request.minContextWindow) || request.minContextWindow < 1)) {
    throw new Error('invalid selective inference minimum context window');
  }
  if (request.maxInputCostPerMillion !== undefined &&
      (!finite(request.maxInputCostPerMillion) || request.maxInputCostPerMillion < 0)) {
    throw new Error('invalid selective inference cost ceiling');
  }
  if (request.complexity !== undefined && !COMPLEXITIES.has(request.complexity)) {
    throw new Error('invalid selective inference complexity');
  }
  if (request.urgency !== undefined && !URGENCIES.has(request.urgency)) {
    throw new Error('invalid selective inference urgency');
  }
  if (request.maxLatencyMs !== undefined && (!finite(request.maxLatencyMs) || request.maxLatencyMs <= 0)) {
    throw new Error('invalid selective inference latency ceiling');
  }
  if (request.preferredModelId !== undefined && !nonEmpty(request.preferredModelId)) {
    throw new Error('invalid selective inference preferred model id');
  }
  if (request.maxOutputTokens !== undefined && (!Number.isSafeInteger(request.maxOutputTokens) || request.maxOutputTokens < 1)) {
    throw new Error('invalid selective inference max output tokens');
  }
  if (request.temperature !== undefined &&
      (!finite(request.temperature) || request.temperature < 0 || request.temperature > 2)) {
    throw new Error('invalid selective inference temperature');
  }
  if (request.correlationId !== undefined && !nonEmpty(request.correlationId)) {
    throw new Error('invalid selective inference correlation id');
  }
  if (request.timeoutMs !== undefined && (!finite(request.timeoutMs) || request.timeoutMs < 1)) {
    throw new Error('invalid selective inference timeout');
  }
  if (request.messages !== undefined &&
      (!Array.isArray(request.messages) || request.messages.length === 0 || request.messages.length > 200)) {
    throw new Error('invalid selective inference messages');
  }
  if (request.allowFallback !== undefined && typeof request.allowFallback !== 'boolean') {
    throw new Error('invalid selective inference allowFallback flag');
  }
  if (request.now !== undefined && !finite(request.now)) throw new Error('invalid selective inference timestamp');
}

function decisionIdFor(input: {
  tenantId: string;
  request: SelectiveInferenceRequest;
  deterministic: boolean;
}): string {
  const { tenantId, request, deterministic } = input;
  return createHash('sha256').update(JSON.stringify({
    tenantId,
    positionId: request.positionId,
    jurisdiction: request.jurisdiction,
    alertId: request.alertId,
    task: request.task,
    deterministic,
    requiredSourceIds: [...(request.requiredSourceIds ?? [])],
    taskTags: [...(request.taskTags ?? [])],
    requiredCapabilities: [...(request.requiredCapabilities ?? [])],
    requiredModalities: [...(request.requiredModalities ?? [])],
    complexity: request.complexity ?? null,
    urgency: request.urgency ?? null,
    preferredModelId: request.preferredModelId ?? null,
    maxInputCostPerMillion: request.maxInputCostPerMillion ?? null,
    minContextWindow: request.minContextWindow ?? null,
    maxLatencyMs: request.maxLatencyMs ?? null,
  })).digest('hex');
}

function resolveOutcome(result: SelectiveModelInvocationResult): SelectiveInferenceAttempt['outcome'] {
  if (!result.allowed) return 'DENIED';
  if (result.completed) return 'COMPLETED';
  const error = result.error ?? result.result?.error;
  return error === 'provider_timeout' || error === 'timeout' ? 'TIMEOUT' : 'FAILED';
}

function buildMessages(
  request: SelectiveInferenceRequest,
  alert: StrategyAlertRecord,
  compiled: ProgressiveCompiledContext,
): readonly ProviderMessage[] {
  if (request.messages !== undefined) return request.messages.map((message) => ({ ...message }));
  const alertSummary = [
    `Strategy: ${alert.strategyId}@${alert.strategyVersion}`,
    `Instrument: ${alert.instrument}`,
    `State: ${alert.state}`,
    `Reason: ${alert.reason}`,
    `DetectedAt: ${alert.detectedAt}`,
    `AlertId: ${alert.alertId}`,
  ].join('\n');
  return [
    {
      role: 'system',
      content: 'Advisory selective inference only. Outputs are untrusted and never authorize execution.',
    },
    {
      role: 'user',
      content: [
        `Task: ${request.task}`,
        alertSummary,
        `Context manifest: ${compiled.manifest.manifestId}`,
        compiled.text,
      ].join('\n\n'),
    },
  ];
}

/**
 * Qualified-alert selective inference coordinator. Deterministic work never calls a
 * model. Model work compiles task-relevant authorized context first, routes through
 * the deterministic resource router and invokes only authorized, eligible candidates.
 * Model output is advisory and never authorizes execution.
 */
export class SelectiveInferenceCoordinator {
  private readonly dependencies: SelectiveInferenceDependencies;
  private readonly clock: () => number;

  constructor(dependencies: SelectiveInferenceDependencies) {
    if (!dependencies || !nonEmpty(dependencies.tenantId) ||
        typeof dependencies.authorize !== 'function' ||
        typeof dependencies.compileContext !== 'function') {
      throw new Error('selective inference dependencies are incomplete');
    }
    this.dependencies = dependencies;
    this.clock = dependencies.clock ?? (() => Date.now());
  }

  async process(request: SelectiveInferenceRequest): Promise<SelectiveInferenceResult> {
    validateRequest(request);
    const evaluatedAt = request.now ?? this.clock();
    if (!finite(evaluatedAt)) throw new Error('selective inference clock returned an invalid timestamp');
    const deterministic = request.deterministic === true || request.requiresInference === false;
    const decisionId = decisionIdFor({ tenantId: this.dependencies.tenantId, request, deterministic });
    const auditBase = {
      type: 'selective_inference' as const,
      tenantId: this.dependencies.tenantId,
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      alertId: request.alertId,
      decisionId,
      executionAuthorized: false as const,
      occurredAt: evaluatedAt,
      includedSourceIds: [] as readonly string[],
      excludedSources: [] as ReadonlyArray<{ id: string; reason: string; detail?: string }>,
      fallbackUsed: false,
      attempts: [] as readonly SelectiveInferenceAttempt[],
    };

    const finalize = (
      path: SelectiveInferencePath,
      handled: boolean,
      reasons: readonly string[],
      details: {
        alert?: StrategyAlertRecord;
        context?: SelectiveInferenceContext;
        routing?: ModelRoutingDecision;
        invocation?: SelectiveInferenceInvocation;
        attempts?: readonly SelectiveInferenceAttempt[];
        fallbackUsed?: boolean;
        selectedModelId?: string;
      } = {},
    ): SelectiveInferenceResult => {
      const attempts = [...(details.attempts ?? [])].map((attempt) => ({
        ...attempt,
        reasons: [...attempt.reasons],
      }));
      const result: SelectiveInferenceResult = {
        handled,
        path,
        decisionId,
        alertId: request.alertId,
        executionAuthorized: false,
        reasons: [...reasons],
        ...(details.context === undefined ? {} : { context: details.context }),
        ...(details.routing === undefined ? {} : { routing: details.routing }),
        ...(details.invocation === undefined ? {} : { invocation: details.invocation }),
        attempts,
      };
      const event: SelectiveInferenceAuditEvent = {
        ...auditBase,
        ...(details.alert === undefined ? {} : {
          strategyId: details.alert.strategyId,
          instrument: details.alert.instrument,
        }),
        path,
        handled,
        reasons: [...reasons],
        ...(details.context === undefined ? {} : {
          contextAssignmentId: details.context.assignmentId,
          contextManifestId: details.context.manifestId,
          includedSourceIds: [...details.context.includedSourceIds],
          excludedSources: details.context.excludedSources.map((item) => ({ ...item })),
        }),
        ...(details.routing === undefined ? {} : { routingDecisionId: details.routing.decisionId }),
        ...(details.selectedModelId === undefined ? {} : { selectedModelId: details.selectedModelId }),
        fallbackUsed: details.fallbackUsed ?? false,
        attempts,
      };
      this.dependencies.audit?.(event);
      return result;
    };

    const readAuth = this.dependencies.authorize('strategy:surveillance:read', evaluatedAt);
    if (!readAuth.allowed) {
      return finalize('DENIED', false, [...readAuth.reasons]);
    }

    if (!this.dependencies.getAlert) {
      return finalize('NOT_QUALIFIED', false, ['alert_lifecycle_not_configured']);
    }
    const alert = await this.dependencies.getAlert(request.alertId);
    if (!alert) return finalize('NOT_QUALIFIED', false, ['alert_not_found']);
    if (alert.tenantId !== this.dependencies.tenantId) {
      return finalize('DENIED', false, ['tenant_mismatch'], { alert });
    }
    if (alert.state !== 'QUALIFIED') {
      return finalize('NOT_QUALIFIED', false, ['alert_not_qualified'], { alert });
    }
    if (alert.expiresAt !== undefined && alert.expiresAt <= evaluatedAt) {
      return finalize('NOT_QUALIFIED', false, ['alert_expired'], { alert });
    }
    if (deterministic) {
      return finalize('DETERMINISTIC', true, ['deterministic_path_no_model_invocation'], { alert });
    }

    const contextAuth = this.dependencies.authorize('context:compile', evaluatedAt);
    if (!contextAuth.allowed) {
      return finalize('DENIED', false, [...contextAuth.reasons], { alert });
    }
    const taskTags = [...new Set([...(request.taskTags ?? []), alert.strategyId, alert.instrument])].sort();
    const assignment: ProgressiveAssignment = {
      id: request.assignmentId ?? `selective:${alert.alertId}`,
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      requiredSourceIds: [...(request.requiredSourceIds ?? [])],
      tokenBudget: request.tokenBudget ?? 4096,
      taskTags,
    };
    const compiled = this.dependencies.compileContext(assignment);
    const context: SelectiveInferenceContext = {
      assignmentId: assignment.id,
      manifestId: compiled.manifest.manifestId,
      textDigest: compiled.manifest.textDigest,
      includedSourceIds: compiled.included.map((item) => item.id),
      excludedSources: compiled.excluded.map((item) => ({
        id: item.id,
        reason: item.reason,
        ...(item.detail === undefined ? {} : { detail: item.detail }),
      })),
      totalTokens: compiled.totalTokens,
      manifest: compiled.manifest,
    };

    if (!this.dependencies.hasProviderRegistry) {
      return finalize('NOT_ROUTED', false, ['provider_registry_not_configured'], { alert, context });
    }
    if (!this.dependencies.routeModel) {
      return finalize('NOT_ROUTED', false, ['model_router_not_configured'], { alert, context });
    }
    if (!this.dependencies.invokeModel) {
      return finalize('NOT_ROUTED', false, ['provider_adapter_not_configured'], { alert, context });
    }
    const routingRequest: ModelRoutingRequest = {
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      task: request.task,
      now: evaluatedAt,
      ...(request.requiredCapabilities === undefined ? {} : { requiredCapabilities: [...request.requiredCapabilities] }),
      ...(request.requiredModalities === undefined ? {} : { requiredModalities: [...request.requiredModalities] }),
      ...(request.minContextWindow === undefined ? {} : { minContextWindow: request.minContextWindow }),
      ...(request.maxInputCostPerMillion === undefined ? {} : { maxInputCostPerMillion: request.maxInputCostPerMillion }),
      ...(request.complexity === undefined ? {} : { complexity: request.complexity }),
      ...(request.urgency === undefined ? {} : { urgency: request.urgency }),
      ...(request.maxLatencyMs === undefined ? {} : { maxLatencyMs: request.maxLatencyMs }),
      ...(request.preferredModelId === undefined ? {} : { preferredModelId: request.preferredModelId }),
    };
    const routing = this.dependencies.routeModel(routingRequest);
    if (!routing.routed || routing.candidates.length === 0) {
      return finalize('NOT_ROUTED', false, [...routing.reasons], { alert, context, routing });
    }

    const modelAuth = this.dependencies.authorize('model:invoke', evaluatedAt);
    if (!modelAuth.allowed) {
      return finalize('DENIED', false, [...modelAuth.reasons], { alert, context, routing });
    }

    const allowFallback = request.allowFallback !== false;
    const candidates = allowFallback ? routing.candidates : routing.candidates.slice(0, 1);
    const messages = buildMessages(request, alert, compiled);
    const attempts: SelectiveInferenceAttempt[] = [];
    let successful: SelectiveInferenceInvocation | undefined;
    let lastInvocation: SelectiveInferenceInvocation | undefined;
    let modelDenied = false;
    let denialReasons: string[] = [];

    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index]!;
      const providerId = candidate.provider?.id ?? candidate.model.providerId;
      let response: SelectiveModelInvocationResult;
      try {
        response = await this.dependencies.invokeModel({
          positionId: request.positionId,
          jurisdiction: request.jurisdiction,
          providerId,
          modelId: candidate.model.id,
          messages,
          ...(request.maxOutputTokens === undefined ? {} : { maxOutputTokens: request.maxOutputTokens }),
          ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          correlationId: request.correlationId ?? alert.alertId,
          ...(request.timeoutMs === undefined ? {} : { timeoutMs: request.timeoutMs }),
          now: evaluatedAt,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'adapter_invocation_error';
        response = {
          allowed: false,
          completed: false,
          decisionId: modelAuth.decisionId,
          reasons: ['adapter_invocation_error'],
          error: message,
        };
      }
      const outcome = resolveOutcome(response);
      const attempt: SelectiveInferenceAttempt = {
        modelId: candidate.model.id,
        providerId,
        allowed: response.allowed,
        completed: response.completed,
        decisionId: response.decisionId,
        outcome,
        reasons: [...response.reasons],
        ...(response.error === undefined ? {} : { error: response.error }),
      };
      attempts.push(attempt);
      const invocation: SelectiveInferenceInvocation = {
        modelId: candidate.model.id,
        providerId,
        allowed: response.allowed,
        completed: response.completed,
        decisionId: response.decisionId,
        outcome,
        reasons: [...response.reasons],
        ...(response.result?.content === undefined ? {} : { content: response.result.content }),
        ...(response.result === undefined ? {} : { result: response.result }),
        ...(response.error === undefined ? {} : { error: response.error }),
      };
      lastInvocation = invocation;
      if (!response.allowed) {
        modelDenied = true;
        denialReasons = [...response.reasons];
        break;
      }
      if (response.completed) {
        successful = invocation;
        const reasons = [
          'qualified_alert_routed',
          ...(index > 0 ? ['fallback_selected'] : []),
          'model_invocation_completed',
        ];
        return finalize('SELECTIVE_INFERENCE', true, reasons, {
          alert,
          context,
          routing,
          invocation,
          attempts,
          fallbackUsed: index > 0,
          selectedModelId: candidate.model.id,
        });
      }
    }

    const fallbackUsed = attempts.length > 1;
    if (modelDenied) {
      return finalize('DENIED', false, ['model_invocation_denied', ...denialReasons], {
        alert,
        context,
        routing,
        ...(lastInvocation === undefined ? {} : { invocation: lastInvocation }),
        attempts,
        fallbackUsed,
      });
    }
    return finalize('SELECTIVE_INFERENCE_FAILED', false, ['all_model_attempts_failed'], {
      alert,
      context,
      routing,
      ...(lastInvocation === undefined ? {} : { invocation: lastInvocation }),
      attempts,
      fallbackUsed,
      selectedModelId: routing.selected?.model.id,
    });
  }
}
