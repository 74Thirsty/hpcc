import test from 'node:test';
import assert from 'node:assert/strict';
import { createHpccRuntime } from '../core/application/runtime.ts';
import type { HpccRuntime } from '../core/application/runtime.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import type { RichContextSource } from '../core/context/validation.ts';
import { verifyManifest } from '../core/context/manifest.ts';
import {
  InMemoryStrategyAlertRepository,
  StrategyAlertLifecycle,
  type StrategyAlertRecord,
} from '../core/trading/alert-lifecycle.ts';
import {
  createModelRegistry,
  createModelRouter,
  createProviderRegistry,
} from '../core/resources/index.ts';
import type { ModelDefinition, ModelProviderDefinition } from '../core/resources/index.ts';
import { ASSE_RUNTIME_SERVICES } from '../adapters/asse/runtime-services.ts';
import { createProviderAdapter, type ProviderTransport } from '../adapters/providers/adapter.ts';

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'board', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all'], capabilities: ['authority:approve'] },
    {
      id: 'trader', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'],
      capabilities: [
        'strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage',
        'context:compile', 'model:invoke',
      ],
    },
    {
      id: 'no-context', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'],
      capabilities: ['strategy:surveillance:read', 'model:invoke'],
    },
    {
      id: 'no-model', departmentId: 'trading', parentPositionId: 'board', jurisdiction: ['trading'],
      capabilities: ['strategy:surveillance:read', 'context:compile'],
    },
    {
      id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'],
      capabilities: ['context:compile', 'model:invoke', 'strategy:surveillance:read'],
    },
  ],
};

const sources: RichContextSource[] = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Owner mandatory governance controls.', positionIds: [], jurisdictions: [] },
  { id: 'strategy-playbook', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'RSI mean reversion alert review playbook.', positionIds: [], jurisdictions: ['trading'], taskTags: ['alert_review'] },
  { id: 'alert-evidence', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'Alert evidence packet for the qualified event.', positionIds: [], jurisdictions: ['trading'] },
  { id: 'archive-note', version: '1', layer: 4, authority: 'APPROVED', required: false, text: 'Unrelated archive note that must never enter selective inference.', positionIds: [], jurisdictions: ['trading'] },
  { id: 'engineer-runbook', version: '1', layer: 3, authority: 'APPROVED', required: false, text: 'Engineering runbook out of scope for trading positions.', positionIds: ['engineer'], jurisdictions: ['hpcc'] },
];

const primaryModel: ModelDefinition = {
  id: 'model-primary', providerId: 'provider-primary', version: '1.0', status: 'ACTIVE',
  modalities: ['text', 'code'], capabilities: ['reasoning', 'alert_review'], contextWindow: 128_000,
  maxOutputTokens: 4_000, cost: { currency: 'USD', inputPerMillion: 12, outputPerMillion: 24 },
  positionIds: [], jurisdictions: ['trading'], metadata: { specialist: 'risk' },
};
const fallbackModel: ModelDefinition = {
  id: 'model-fallback', providerId: 'provider-fallback', version: '1.0', status: 'ACTIVE',
  modalities: ['text'], capabilities: ['reasoning', 'alert_review'], contextWindow: 64_000,
  maxOutputTokens: 4_000, cost: { currency: 'USD', inputPerMillion: 2, outputPerMillion: 4 },
  positionIds: [], jurisdictions: ['trading'], metadata: {},
};
const primaryProvider: ModelProviderDefinition = {
  id: 'provider-primary', name: 'Primary Provider', kind: 'model_inference', version: '1.0',
  status: 'TEST_VERIFIED', health: 'HEALTHY', endpoint: 'https://primary.example.test/v1',
  authentication: { mode: 'injected', credentialReference: 'vault://providers/primary' },
  modelIds: ['model-primary'], positionIds: [],
  jurisdictions: ['trading'], rateLimits: { requestsPerMinute: 60 },
  cost: { unit: 'token', amount: 0.00001, currency: 'USD' },
  metadata: { reliability: 0.98, latencyMs: 200 },
};
const fallbackProvider: ModelProviderDefinition = {
  ...primaryProvider, id: 'provider-fallback', name: 'Fallback Provider', modelIds: ['model-fallback'],
  cost: { unit: 'token', amount: 0.000002, currency: 'USD' },
  metadata: { reliability: 0.80, latencyMs: 1500 },
};

function alertRecord(overrides: Partial<StrategyAlertRecord> = {}): StrategyAlertRecord {
  return {
    tenantId: 'tenant-a',
    alertId: 'alert-qualified-1',
    strategyId: 'strat_mr_rsi',
    strategyVersion: '1.0.0',
    instrument: 'TEST',
    eventId: 'ev-1',
    correlationId: 'strat_mr_rsi:TEST',
    detectedAt: 1_000,
    state: 'QUALIFIED',
    reason: 'qualified_rsi_mean_reversion',
    expiresAt: 100_000,
    evidence: { direction: 'LONG', confidence: 0.8 },
    executionAuthorized: false,
    version: 1,
    updatedAt: 1_200,
    transitions: [
      { state: 'TRIGGERED', reason: 'triggered', at: 1_000 },
      { state: 'QUALIFIED', reason: 'qualified', at: 1_200 },
    ],
    ...overrides,
  };
}

async function seedAlert(record: StrategyAlertRecord = alertRecord()): Promise<InMemoryStrategyAlertRepository> {
  const repository = new InMemoryStrategyAlertRepository();
  const lifecycle = new StrategyAlertLifecycle({ repository });
  if (record.state !== 'TRIGGERED' && record.state !== 'QUALIFIED') {
    throw new Error(`test seed state must be TRIGGERED or QUALIFIED, got ${record.state}`);
  }
  await lifecycle.record(record.tenantId, {
    alertId: record.alertId,
    strategyId: record.strategyId,
    strategyVersion: record.strategyVersion,
    instrument: record.instrument,
    eventId: record.eventId,
    detectedAt: record.detectedAt,
    state: record.state,
    reason: record.reason,
    ...(record.expiresAt === undefined ? {} : { expiresAt: record.expiresAt }),
    evidence: record.evidence,
    executionAuthorized: false,
  });
  return repository;
}

function createTransport(response: string, failures: string[] = []): { transport: ProviderTransport; calls: Array<{ modelId: string; providerId: string; messages: readonly { role: string; content: string }[] }> } {
  const calls: Array<{ modelId: string; providerId: string; messages: readonly { role: string; content: string }[] }> = [];
  const transport: ProviderTransport = {
    async complete(request) {
      calls.push({ modelId: request.modelId, providerId: request.providerId, messages: request.messages });
      if (failures.includes(request.modelId)) throw new Error('simulated_provider_failure');
      return { responseId: `resp-${calls.length}`, content: response, usage: { inputTokens: 20, outputTokens: 5 } };
    },
  };
  return { transport, calls };
}

function createRuntime(options: {
  alerts: InMemoryStrategyAlertRepository;
  transport: ProviderTransport;
  models?: readonly ModelDefinition[];
} ): HpccRuntime {
  return createHpccRuntime({
    tenantId: 'tenant-a',
    organization,
    contextSources: sources,
    countTokens: (text) => (text.trim() === '' ? 0 : text.trim().split(/\s+/).length),
    runtimeServices: ASSE_RUNTIME_SERVICES,
    strategyAlerts: options.alerts,
    models: options.models ?? [primaryModel, fallbackModel],
    providers: [primaryProvider, fallbackProvider],
    adapters: { provider: createProviderAdapter({ transport: options.transport, clock: () => 10_000 }) },
    selectiveInferenceAudit: () => {},
  });
}

const requestBase = {
  positionId: 'trader',
  jurisdiction: 'trading',
  alertId: 'alert-qualified-1',
  task: 'review qualified alert risk',
  taskTags: ['alert_review'],
  requiredSourceIds: ['alert-evidence'],
  tokenBudget: 400,
  requiredCapabilities: ['reasoning', 'alert_review'],
  complexity: 'HIGH' as const,
  urgency: 'CRITICAL' as const,
  preferredModelId: 'model-primary',
  now: 10_000,
};

test('model router ranks by urgency, availability, cost and provider reliability with deterministic fallback candidates', () => {
  const models = createModelRegistry([primaryModel, fallbackModel]);
  const providers = createProviderRegistry([primaryProvider, { ...fallbackProvider, health: 'UNAVAILABLE' }]);
  const router = createModelRouter({ models, providers, clock: () => 500 });
  const urgent = router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'urgent alert review',
    requiredCapabilities: ['reasoning'], urgency: 'CRITICAL',
  });
  assert.equal(urgent.routed, true);
  assert.equal(urgent.selected?.model.id, 'model-primary');
  assert.deepEqual(urgent.candidates.map((candidate) => candidate.model.id), ['model-primary']);
  assert.ok(urgent.candidates[0]!.reasons.includes('provider_eligible'));

  const costAware = createModelRouter({
    models,
    providers: createProviderRegistry([primaryProvider, { ...fallbackProvider, metadata: { reliability: 0.99, latencyMs: 900 } }]),
  }).route({
    positionId: 'trader', jurisdiction: 'trading', task: 'low urgency summary',
    requiredCapabilities: ['reasoning'], urgency: 'LOW',
  });
  assert.equal(costAware.selected?.model.id, 'model-fallback');

  const reliable = router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'critical alert review',
    requiredCapabilities: ['reasoning'], urgency: 'CRITICAL',
  });
  assert.equal(reliable.selected?.model.id, 'model-primary');
  assert.equal(reliable.selected?.provider?.metadata.reliability, 0.98);
  const latencyDenied = router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'fast critical review',
    requiredCapabilities: ['reasoning'], urgency: 'CRITICAL', maxLatencyMs: 100,
  });
  assert.equal(latencyDenied.routed, false);
  assert.ok(latencyDenied.excluded.every((entry) => entry.reasons.includes('latency_exceeds_budget')));
});

test('qualified alert compiles only relevant authorized context and invokes the routed model with audit', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('bounded advisory output');
  const runtime = createRuntime({ alerts, transport });
  const result = await runtime.processQualifiedAlert(requestBase);
  assert.equal(result.handled, true);
  assert.equal(result.path, 'SELECTIVE_INFERENCE');
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.alertId, 'alert-qualified-1');
  assert.ok(result.context);
  assert.equal(result.context?.manifestId, result.context?.manifest.manifestId);
  assert.equal(verifyManifest(result.context!.manifest), true);
  assert.deepEqual(
    result.context?.includedSourceIds,
    ['owner-rules', 'alert-evidence', 'strategy-playbook'],
  );
  assert.equal(result.context?.excludedSources.find((item) => item.id === 'archive-note')?.reason, 'not-requested');
  assert.equal(result.context?.excludedSources.find((item) => item.id === 'engineer-runbook')?.reason, 'out-of-scope');
  assert.equal(result.routing?.selected?.model.id, 'model-primary');
  assert.equal(result.routing?.selected?.provider?.id, 'provider-primary');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.modelId, 'model-primary');
  const prompt = calls[0]!.messages.map((message) => message.content).join('\n');
  assert.match(prompt, /Owner mandatory governance controls/);
  assert.match(prompt, /Alert evidence packet/);
  assert.match(prompt, /RSI mean reversion alert review playbook/);
  assert.doesNotMatch(prompt, /Unrelated archive note/);
  assert.doesNotMatch(prompt, /Engineering runbook/);
  assert.equal(result.invocation?.completed, true);
  assert.equal(result.invocation?.content, 'bounded advisory output');
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0]!.outcome, 'COMPLETED');

  const audit = runtime.selectiveInferenceAuditLog();
  assert.equal(audit.length, 1);
  assert.equal(audit[0]!.type, 'selective_inference');
  assert.equal(audit[0]!.path, 'SELECTIVE_INFERENCE');
  assert.equal(audit[0]!.contextManifestId, result.context?.manifestId);
  assert.deepEqual(audit[0]!.includedSourceIds, ['owner-rules', 'alert-evidence', 'strategy-playbook']);
  assert.equal(audit[0]!.selectedModelId, 'model-primary');
  assert.ok(runtime.adapterAuditLog().some((event) => event.adapter === 'provider' && event.allowed && event.completed));
  assert.ok(runtime.adapterAuditLog().every((event) => event.capability !== 'model:invoke' || event.allowed));
});

test('failed primary model falls back deterministically to the next eligible routed candidate', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('fallback advisory output', ['model-primary']);
  const runtime = createRuntime({ alerts, transport });
  const result = await runtime.processQualifiedAlert({ ...requestBase, preferredModelId: undefined, allowFallback: true });
  assert.equal(result.path, 'SELECTIVE_INFERENCE');
  assert.equal(result.invocation?.completed, true);
  assert.equal(result.invocation?.modelId, 'model-fallback');
  assert.equal(result.invocation?.content, 'fallback advisory output');
  assert.deepEqual(calls.map((call) => call.modelId), ['model-primary', 'model-fallback']);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0]!.outcome, 'FAILED');
  assert.equal(result.attempts[1]!.outcome, 'COMPLETED');
  assert.deepEqual(result.routing?.candidates.map((candidate) => candidate.model.id), ['model-primary', 'model-fallback']);
  assert.ok(result.reasons.includes('fallback_selected'));
  const audit = runtime.selectiveInferenceAuditLog();
  assert.equal(audit[0]!.attempts.length, 2);
  assert.equal(audit[0]!.selectedModelId, 'model-fallback');

  const strictCalls = createTransport('should not invoke', ['model-primary']);
  const strictRuntime = createRuntime({ alerts, transport: strictCalls.transport });
  const failed = await strictRuntime.processQualifiedAlert({
    ...requestBase, preferredModelId: undefined, allowFallback: false,
  });
  assert.equal(failed.path, 'SELECTIVE_INFERENCE_FAILED');
  assert.equal(failed.handled, false);
  assert.equal(strictCalls.calls.length, 1);
});

test('deterministic work stays non-LLM and unqualified/expired alerts never compile or invoke', async () => {
  const alerts = await seedAlert(alertRecord({ state: 'TRIGGERED' }));
  const { transport, calls } = createTransport('should not run');
  const runtime = createRuntime({ alerts, transport });

  const notQualified = await runtime.processQualifiedAlert(requestBase);
  assert.equal(notQualified.handled, false);
  assert.equal(notQualified.path, 'NOT_QUALIFIED');
  assert.ok(notQualified.reasons.includes('alert_not_qualified'));
  assert.equal(notQualified.context, undefined);
  assert.equal(notQualified.routing, undefined);
  assert.equal(calls.length, 0);

  const deterministic = await runtime.processQualifiedAlert({
    ...requestBase, deterministic: true, now: 10_000,
  });
  assert.equal(deterministic.path, 'NOT_QUALIFIED');
  assert.equal(calls.length, 0);

  const qualifiedAlerts = await seedAlert(alertRecord({ alertId: 'alert-qualified-det', state: 'QUALIFIED' }));
  const detRuntime = createRuntime({ alerts: qualifiedAlerts, transport });
  const deterministicResult = await detRuntime.processQualifiedAlert({
    ...requestBase, alertId: 'alert-qualified-det', deterministic: true,
  });
  assert.equal(deterministicResult.handled, true);
  assert.equal(deterministicResult.path, 'DETERMINISTIC');
  assert.equal(deterministicResult.context, undefined);
  assert.equal(deterministicResult.routing, undefined);
  assert.equal(calls.length, 0);
  assert.ok(deterministicResult.reasons.includes('deterministic_path_no_model_invocation'));

  const expiredAlerts = await seedAlert(alertRecord({ alertId: 'alert-expired', state: 'QUALIFIED', expiresAt: 9_000 }));
  const expiredRuntime = createRuntime({ alerts: expiredAlerts, transport });
  const expired = await expiredRuntime.processQualifiedAlert({ ...requestBase, alertId: 'alert-expired', now: 10_000 });
  assert.equal(expired.path, 'NOT_QUALIFIED');
  assert.ok(expired.reasons.includes('alert_expired'));
  assert.equal(calls.length, 0);
});

test('missing context or model capability denies without unauthorized adapter or context calls', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('must not run');
  const runtime = createRuntime({ alerts, transport });

  const noContext = await runtime.processQualifiedAlert({ ...requestBase, positionId: 'no-context' });
  assert.equal(noContext.handled, false);
  assert.equal(noContext.path, 'DENIED');
  assert.ok(noContext.reasons.includes('capability_denied'));
  assert.equal(noContext.context, undefined);
  assert.equal(calls.length, 0);
  assert.equal(runtime.adapterAuditLog().filter((event) => event.adapter === 'provider' && event.allowed).length, 0);

  const noModel = await runtime.processQualifiedAlert({ ...requestBase, positionId: 'no-model' });
  assert.equal(noModel.path, 'DENIED');
  assert.ok(noModel.reasons.includes('capability_denied'));
  assert.ok(noModel.context);
  assert.equal(calls.length, 0);
  assert.equal(runtime.adapterAuditLog().filter((event) => event.adapter === 'provider' && event.allowed).length, 0);
  assert.equal(runtime.selectiveInferenceAuditLog().at(-1)?.path, 'DENIED');
});

test('routing denial with no eligible specialist model fails closed without provider invocation', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('must not run');
  const runtime = createRuntime({
    alerts, transport, models: [{ ...primaryModel, capabilities: ['summarize'] }, fallbackModel],
  });
  const denied = await runtime.processQualifiedAlert({
    ...requestBase, requiredCapabilities: ['reasoning', 'alert_review'], preferredModelId: undefined,
    requiredModalities: ['image'],
  });
  assert.equal(denied.handled, false);
  assert.equal(denied.path, 'NOT_ROUTED');
  assert.equal(denied.routing?.routed, false);
  assert.equal(calls.length, 0);
  assert.equal(runtime.selectiveInferenceAuditLog().at(-1)?.path, 'NOT_ROUTED');

  const costDenied = await runtime.processQualifiedAlert({
    ...requestBase, maxInputCostPerMillion: 0, preferredModelId: undefined, requiredModalities: ['text'],
  });
  assert.equal(costDenied.path, 'NOT_ROUTED');
  assert.equal(calls.length, 0);
});

test('selective inference requires provider registry availability for verified routing', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('must not run');
  const runtime = createHpccRuntime({
    tenantId: 'tenant-a',
    organization,
    contextSources: sources,
    countTokens: (text) => text.length, runtimeServices: ASSE_RUNTIME_SERVICES,
    strategyAlerts: alerts,
    models: [primaryModel, fallbackModel],
    adapters: { provider: createProviderAdapter({ transport, clock: () => 10_000 }) },
  });
  const result = await runtime.processQualifiedAlert(requestBase);
  assert.equal(result.path, 'NOT_ROUTED');
  assert.ok(result.reasons.includes('provider_registry_not_configured'));
  assert.equal(calls.length, 0);
  assert.equal(result.executionAuthorized, false);
});

test('runtime context compilation digest and source decision are stable for repeated selective requests', async () => {
  const alerts = await seedAlert();
  const { transport, calls } = createTransport('advisory');
  const runtime = createRuntime({ alerts, transport });
  const first = await runtime.processQualifiedAlert(requestBase);
  const second = await runtime.processQualifiedAlert(requestBase);
  assert.equal(first.context?.manifestId, second.context?.manifestId);
  assert.equal(first.context?.textDigest, second.context?.textDigest);
  assert.equal(calls.length, 2);
  assert.equal(first.executionAuthorized, false);
  assert.equal(second.executionAuthorized, false);
  const audit = runtime.selectiveInferenceAuditLog();
  assert.equal(audit.length, 2);
  assert.equal(audit[0]!.decisionId, audit[1]!.decisionId);
  assert.equal(audit[0]!.contextManifestId, first.context?.manifestId);
  assert.equal(audit[1]!.contextManifestId, second.context?.manifestId);
});
