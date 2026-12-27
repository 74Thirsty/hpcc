import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_SOPS,
  SopRegistry,
  createCanonicalSopRegistry,
  validateSopDefinition,
  validateSopWorkflowLinks,
} from '../core/execution/sop.ts';
import { createCanonicalWorkflowSystem } from '../core/execution/pipelines.ts';

test('canonical SOP registry covers every operational action with complete definitions and workflow links', () => {
  const { sops, workflows } = createCanonicalWorkflowSystem();
  const actions = new Set(sops.list().map((sop) => sop.action));
  for (const required of [
    'context.compile', 'assignment.execute', 'account.discover', 'portfolio.evaluate',
    'market.surveillance.scan', 'opportunity.qualify', 'risk.evaluate', 'order.prepare',
    'order.submit', 'order.monitor', 'order.cancel', 'position.monitor', 'position.exit',
    'outcome.record', 'reconciliation.run', 'workflow.recover', 'diagnostics.collect',
    'owner.command.purchase', 'owner.command.sale',
  ]) {
    assert.ok(actions.has(required), `missing SOP action ${required}`);
  }
  for (const sop of sops.list()) {
    validateSopDefinition(sop);
    assert.ok(sop.purpose.length > 10);
    assert.ok(sop.requiredAuthority.capabilities.length > 0);
    assert.ok(sop.prerequisites.length > 0);
    assert.ok(sop.requiredContext.description.length > 0);
    assert.ok(sop.validation.length > 0);
    assert.ok(sop.failureHandling.description.length > 0);
    assert.ok(sop.escalation.conditions.length > 0);
    assert.ok(sop.recovery.description.length > 0);
    assert.ok(sop.evidence.length > 0);
    assert.ok(sop.completionCriteria.length > 0);
  }
  assert.equal(workflows.list().length, sops.list().length);
  validateSopWorkflowLinks(sops, workflows.list());
});

test('SOP registry resolves by id or action and rejects duplicates and incomplete definitions', () => {
  const sops = createCanonicalSopRegistry();
  const byAction = sops.resolveOrThrow('owner.command.purchase');
  assert.equal(byAction.id, 'SOP-OWNER-PURCHASE');
  assert.equal(sops.resolve('SOP-OWNER-PURCHASE')?.action, 'owner.command.purchase');
  assert.equal(sops.resolve('does-not-exist'), null);
  assert.deepEqual(CANONICAL_SOPS.map((sop) => sop.action).length, sops.list().length);
  assert.throws(() => new SopRegistry([byAction, byAction]), /duplicate/);
  assert.throws(() => validateSopDefinition({ ...byAction, purpose: '' }), /purpose|identity/);
});

test('SOP workflow link validation catches mismatched steps and missing workflows', () => {
  const { sops, workflows } = createCanonicalWorkflowSystem();
  const purchase = sops.resolveOrThrow('SOP-OWNER-PURCHASE');
  const broken = new SopRegistry([{ ...purchase, executionWorkflow: ['authenticate_owner'] }]);
  assert.throws(() => validateSopWorkflowLinks(broken, workflows.list()), /execution workflow does not match/);
  assert.throws(() => validateSopWorkflowLinks(sops, workflows.list().filter((workflow) => workflow.id !== purchase.workflowId)), /unknown workflow/);
});
