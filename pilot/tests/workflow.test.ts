import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareNextStep, type WorkflowPreparationInput } from '../src/workflow.ts';

const base = (): WorkflowPreparationInput => ({
  workflowId: 'wf-2026-001',
  correlationId: 'corr-001',
  tenantId: 'stratagem-trader',
  compiledContext: {
    text: 'Inherited mandate: protect capital. Robinhood read-only account snapshot is the current tenant boundary.',
    sourceIds: ['org:mandate:v1', 'tenant:robinhood-read:v1'],
  },
  payload: { symbol: 'AAPL', requestId: 'req-1', unusedSecretLikeField: 'must-not-forward' },
  completedStepIds: [],
  stepOutputs: {},
  steps: [{
    id: 'market-read',
    positionId: 'trading/market-research',
    capability: 'market-data.read',
    jurisdiction: 'market-research',
    approval: 'not-required' as const,
    requiredPayloadKeys: ['symbol'],
    requiredOutputKeys: [],
    timeoutMs: 10_000,
  }],
  principalPositionId: 'trading/market-research',
  grants: [{
    positionId: 'trading/market-research',
    capability: 'market-data.read',
    jurisdictions: ['market-research'],
  }],
});

test('prepares only the next authorized position step with a bounded input', () => {
  const prepared = prepareNextStep(base());
  assert.equal(prepared.status, 'ready');
  if (prepared.status !== 'ready') return;
  assert.equal(prepared.step.id, 'market-read');
  assert.equal(prepared.input.workflowId, 'wf-2026-001');
  assert.deepEqual(prepared.input.payload, { symbol: 'AAPL' });
  assert.deepEqual(prepared.input.outputs, {});
  assert.deepEqual(prepared.input.context.sourceIds, ['org:mandate:v1', 'tenant:robinhood-read:v1']);
  assert.equal('unusedSecretLikeField' in prepared.input.payload, false);
});

test('preserves prototype-sensitive allowlisted keys as data, not object mutation', () => {
  const input = base();
  input.payload = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
  input.steps[0].requiredPayloadKeys = ['__proto__'];
  const prepared = prepareNextStep(input);
  assert.equal(prepared.status, 'ready');
  if (prepared.status !== 'ready') return;
  assert.equal(Object.getPrototypeOf(prepared.input.payload), Object.prototype);
  assert.equal(Object.hasOwn(prepared.input.payload, '__proto__'), true);
  assert.deepEqual(prepared.input.payload['__proto__'], { polluted: true });
});

test('isolates nested payload and output values from later caller mutation', () => {
  const input = base();
  const nestedPayload = { levels: [1, 2] };
  const nestedOutput = { quote: { price: 100 } };
  input.payload.details = nestedPayload;
  input.steps[0].requiredPayloadKeys = ['details'];
  input.steps[0].requiredOutputKeys = ['prior'];
  input.steps.unshift({
    id: 'prior-step', positionId: 'trading/market-research', capability: 'market-data.read',
    jurisdiction: 'market-research', approval: 'not-required', requiredPayloadKeys: [],
    requiredOutputKeys: [], timeoutMs: 10_000,
  });
  input.completedStepIds = ['prior-step'];
  input.stepOutputs['prior-step'] = { prior: nestedOutput };

  const prepared = prepareNextStep(input);
  assert.equal(prepared.status, 'ready');
  if (prepared.status !== 'ready') return;
  nestedPayload.levels.push(3);
  nestedOutput.quote.price = 0;
  assert.deepEqual(prepared.input.payload.details, { levels: [1, 2] });
  assert.deepEqual(prepared.input.outputs.prior, { quote: { price: 100 } });
});

test('fails closed when an allowlisted nested value is cyclic', () => {
  const input = base();
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  input.payload.details = cycle;
  input.steps[0].requiredPayloadKeys = ['details'];
  assert.deepEqual(prepareNextStep(input), { status: 'denied', reason: 'invalid-workflow' });
});


test('fails closed when required payload or prior output is missing', () => {
  const input = base();
  input.steps[0].requiredPayloadKeys = ['symbol', 'accountId'];
  const prepared = prepareNextStep(input);
  assert.deepEqual(prepared, { status: 'denied', reason: 'required-input-missing' });
});

test('denies dispatch when the authenticated position differs from the assigned position', () => {
  const input = base();
  input.principalPositionId = 'trading/crypto';
  const prepared = prepareNextStep(input);
  assert.deepEqual(prepared, { status: 'denied', reason: 'position-identity-mismatch' });
});

test('denies a step when capability or jurisdiction is not granted', () => {
  const input = base();
  input.steps[0].jurisdiction = 'brokerage-execution';
  const prepared = prepareNextStep(input);
  assert.deepEqual(prepared, { status: 'denied', reason: 'capability-denied' });
});

test('does not dispatch a later stage until every earlier stage is completed', () => {
  const input = base();
  input.steps.push({
    id: 'summarize', positionId: 'trading/market-research', capability: 'market-data.read',
    jurisdiction: 'market-research', approval: 'not-required', requiredPayloadKeys: [],
    requiredOutputKeys: ['quote'], timeoutMs: 10_000,
  });
  input.completedStepIds = ['summarize'];
  const prepared = prepareNextStep(input);
  assert.deepEqual(prepared, { status: 'denied', reason: 'workflow-order-invalid' });
});

test('returns complete only after all registered steps are complete', () => {
  const input = base();
  input.completedStepIds = ['market-read'];
  assert.deepEqual(prepareNextStep(input), { status: 'complete' });
});
