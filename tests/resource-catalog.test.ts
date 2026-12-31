import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createModelRegistry,
  createModelRouter,
  createProviderRegistry,
  createSkillRegistry,
  createToolRegistry,
} from '../core/resources/index.ts';
import type {
  ModelDefinition,
  ModelProviderDefinition,
  SkillDefinition,
  ToolDefinition,
} from '../core/resources/index.ts';

const model: ModelDefinition = {
  id: 'model-a', providerId: 'provider-a', version: '1.0', status: 'ACTIVE',
  modalities: ['text', 'code'], capabilities: ['reasoning', 'summarize'], contextWindow: 32_000,
  maxOutputTokens: 4_000, cost: { currency: 'USD', inputPerMillion: 2, outputPerMillion: 8 },
  positionIds: [], jurisdictions: ['trading'], metadata: { family: 'test' },
};
const largeModel: ModelDefinition = {
  id: 'model-b', providerId: 'provider-b', version: '1.0', status: 'ACTIVE',
  modalities: ['text', 'image'], capabilities: ['reasoning', 'vision'], contextWindow: 128_000,
  maxOutputTokens: 8_000, cost: { currency: 'USD', inputPerMillion: 10, outputPerMillion: 20 },
  positionIds: ['owner'], jurisdictions: [], metadata: {},
};
const disabledModel: ModelDefinition = { ...model, id: 'model-off', status: 'DISABLED' };

const provider: ModelProviderDefinition = {
  id: 'provider-a', name: 'Provider A', kind: 'model_inference', version: '1.0',
  status: 'TEST_VERIFIED', health: 'HEALTHY', endpoint: 'https://provider-a.example.test/v1',
  authentication: { mode: 'api_key', credentialReference: 'vault://providers/a' },
  modelIds: ['model-a'], positionIds: [], jurisdictions: ['trading'],
  rateLimits: { requestsPerMinute: 60 }, cost: { unit: 'token', amount: 0.000002, currency: 'USD' }, metadata: {},
};
const providerB: ModelProviderDefinition = {
  ...provider, id: 'provider-b', name: 'Provider B', status: 'PRODUCTION_VERIFIED',
  modelIds: ['model-b'], jurisdictions: [], cost: { unit: 'token', amount: 0.00001, currency: 'USD' },
};
const unverifiedProvider: ModelProviderDefinition = {
  ...provider, id: 'provider-c', status: 'UNVERIFIED', modelIds: ['model-b'],
};

const skill: SkillDefinition = {
  id: 'skill-1', version: '1.0.0', status: 'ACTIVE', title: 'Risk review', description: 'Review risk',
  instructions: 'Check limits before acting.', requiredCapabilities: ['strategy:evaluate'],
  positionIds: ['trader'], jurisdictions: ['trading'],
  source: { documentId: 'doc-1', version: '1' }, metadata: {},
};

const tool: ToolDefinition = {
  id: 'tool-read', version: '1', name: 'Read quotes', description: 'Read market quotes', status: 'ACTIVE',
  classification: 'READ', inputSchema: { type: 'object' }, outputSchema: { type: 'object' },
  requiredCapabilities: ['market:read'], positionIds: ['trader'], jurisdictions: ['trading'],
  sideEffects: [], metadata: {},
};
const sideEffectTool: ToolDefinition = {
  ...tool, id: 'tool-order', name: 'Submit order', classification: 'FINANCIAL_SIDE_EFFECT',
  requiredCapabilities: ['order:submit'], sideEffects: ['places_order'],
};

test('model registry scopes discovery and filters by capability, modality, provider, context and cost', () => {
  const registry = createModelRegistry([model, largeModel, disabledModel]);
  const trading = { positionId: 'trader', jurisdiction: 'trading' };
  assert.deepEqual(registry.list(trading).map((item) => item.id), ['model-a']);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }).map((item) => item.id), ['model-a', 'model-b']);
  assert.deepEqual(registry.list({ positionId: 'trader', jurisdiction: 'research' }), []);
  assert.equal(registry.get('model-off', trading), null);
  assert.equal(registry.get('model-b', trading), null);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }, { capability: 'vision' }).map((item) => item.id), ['model-b']);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }, { modality: 'code' }).map((item) => item.id), ['model-a']);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }, { providerId: 'provider-a' }).map((item) => item.id), ['model-a']);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }, { maxInputCostPerMillion: 5 }).map((item) => item.id), ['model-a']);
  assert.deepEqual(registry.list({ positionId: 'owner', jurisdiction: 'trading' }, { minContextWindow: 64_000 }).map((item) => item.id), ['model-b']);
  const copy = registry.get('model-a', trading)!;
  copy.capabilities.push('mutated');
  assert.equal(registry.get('model-a', trading)?.capabilities.includes('mutated'), false);
  assert.throws(() => createModelRegistry([model, model]), /duplicate model id/);
  assert.throws(() => createModelRegistry([{ ...model, contextWindow: 0 }]), /invalid model definition/);
  assert.throws(() => registry.list({ positionId: '', jurisdiction: 'trading' }), /invalid model scope/);
});

test('provider registry enforces credential-free definitions and execution eligibility', () => {
  const registry = createProviderRegistry([provider, providerB, unverifiedProvider]);
  assert.deepEqual(registry.list({ kind: 'model_inference' }).map((item) => item.id), ['provider-a', 'provider-b', 'provider-c']);
  assert.equal(registry.isEligible('provider-a', { positionId: 'trader', jurisdiction: 'trading' }), true);
  assert.equal(registry.isEligible('provider-a', { positionId: 'trader', jurisdiction: 'research' }), false);
  assert.equal(registry.isEligible('provider-b', { positionId: 'trader', jurisdiction: 'research' }), true);
  assert.equal(registry.isEligible('provider-c', { positionId: 'trader', jurisdiction: 'trading' }), false);
  assert.equal(registry.isEligible('missing', { positionId: 'trader', jurisdiction: 'trading' }), false);
  assert.throws(() => createProviderRegistry([{ ...provider, apiKey: 'raw-value' } as never]), /credentials must not appear/);
  assert.throws(() => createProviderRegistry([{ ...provider, endpoint: 'https://user:pass@example.test' }]), /credentials must not appear/);
  assert.throws(() => createProviderRegistry([{ ...provider, authentication: { mode: 'api_key', credentialReference: 'raw-secret' } }]), /invalid provider definition/);
  assert.throws(() => createProviderRegistry([provider, provider]), /duplicate provider id/);
});

test('model router deterministically ranks eligible models and denies when none qualify', () => {
  const models = createModelRegistry([model, largeModel, disabledModel]);
  const providers = createProviderRegistry([provider, providerB, unverifiedProvider]);
  const router = createModelRouter({ models, providers, clock: () => 500 });
  const trading = router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'summarize risk',
    requiredCapabilities: ['reasoning'], minContextWindow: 16_000,
  });
  assert.equal(trading.routed, true);
  assert.equal(trading.selected?.model.id, 'model-a');
  assert.equal(trading.selected?.provider?.id, 'provider-a');
  assert.equal(trading.authorizationRequired, true);
  assert.deepEqual(trading.reasons, ['route_selected']);
  assert.equal(trading.evaluatedAt, 500);
  const preferred = router.route({
    positionId: 'owner', jurisdiction: 'trading', task: 'analyze chart',
    requiredCapabilities: ['reasoning'], preferredModelId: 'model-b',
  });
  assert.equal(preferred.selected?.model.id, 'model-b');
  assert.deepEqual(preferred.candidates.map((candidate) => candidate.model.id), ['model-b', 'model-a']);
  assert.equal(router.route({ positionId: 'trader', jurisdiction: 'trading', task: 'x' }).decisionId,
    router.route({ positionId: 'trader', jurisdiction: 'trading', task: 'x' }).decisionId);
  const unknownProviderRouter = createModelRouter({ models, providers: createProviderRegistry([provider, unverifiedProvider]) });
  const denied = unknownProviderRouter.route({
    positionId: 'owner', jurisdiction: 'trading', task: 'analyze', requiredCapabilities: ['reasoning'],
  });
  assert.equal(denied.routed, true);
  assert.equal(denied.selected?.model.id, 'model-a');
  assert.deepEqual(denied.excluded, [{ modelId: 'model-b', reasons: ['provider_unknown'] }]);
  const missingCapability = router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'vision', requiredCapabilities: ['vision'],
  });
  assert.equal(missingCapability.routed, false);
  assert.deepEqual(missingCapability.reasons, ['no_eligible_model']);
  const noEligible = router.route({
    positionId: 'owner', jurisdiction: 'trading', task: 'vision', maxInputCostPerMillion: 0,
  });
  assert.equal(noEligible.routed, false);
  assert.deepEqual(noEligible.reasons, ['no_eligible_model']);
  assert.throws(() => router.route({ positionId: 'trader', jurisdiction: 'trading', task: '' }), /requires position/);
  assert.throws(() => router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'x', minContextWindow: 0,
  }), /invalid minimum context window/);
  assert.throws(() => router.route({
    positionId: 'trader', jurisdiction: 'trading', task: 'x', maxInputCostPerMillion: -1,
  }), /invalid routing cost ceiling/);
});

test('skill and tool registries scope discovery without granting authority', () => {
  const skills = createSkillRegistry([skill, { ...skill, id: 'skill-draft', status: 'DRAFT' }]);
  const scope = { positionId: 'trader', jurisdiction: 'trading' };
  assert.deepEqual(skills.list(scope).map((item) => item.id), ['skill-1']);
  assert.equal(skills.get('skill-draft', scope), null);
  assert.equal(skills.get('skill-1', { positionId: 'analyst', jurisdiction: 'trading' }), null);
  assert.equal(skills.list(scope, { capability: 'strategy:evaluate' }).length, 1);
  assert.equal(skills.list(scope, { capability: 'order:submit' }).length, 0);
  assert.equal('authorize' in skills, false);
  assert.throws(() => createSkillRegistry([skill, skill]), /duplicate skill id/);
  assert.throws(() => createSkillRegistry([{ ...skill, title: '' }]), /invalid skill definition/);

  const tools = createToolRegistry([tool, sideEffectTool, { ...tool, id: 'tool-off', status: 'DISABLED' }]);
  assert.deepEqual(tools.list(scope).map((item) => item.id), ['tool-order', 'tool-read']);
  assert.deepEqual(tools.discover({ ...scope, requiredCapabilities: ['market:read', 'order:submit'] }).map((item) => item.id), ['tool-order', 'tool-read']);
  assert.deepEqual(tools.discover({ ...scope, requiredCapabilities: ['market:read'], sideEffectFreeOnly: true }).map((item) => item.id), ['tool-read']);
  assert.equal(tools.get('tool-off', scope), null);
  assert.equal(tools.get('tool-read', { positionId: 'analyst', jurisdiction: 'trading' }), null);
  assert.equal('authorize' in tools, false);
  const copy = tools.get('tool-read', scope)!;
  copy.sideEffects.push('mutated');
  assert.deepEqual(tools.get('tool-read', scope)?.sideEffects, []);
  assert.throws(() => createToolRegistry([tool, tool]), /duplicate tool id/);
  assert.throws(() => tools.discover({ ...scope, requiredCapabilities: [''] }), /invalid tool discovery capabilities/);
});
