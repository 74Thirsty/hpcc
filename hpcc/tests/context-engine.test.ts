import test from 'node:test';
import assert from 'node:assert/strict';
import { ContextEngine, compileProgressiveContext } from '../core/context/progressive-loader.ts';
import { verifyManifest } from '../core/context/manifest.ts';
import { evaluateSourceScope, resolveContextScope } from '../core/context/inheritance.ts';
import type { RichContextSource } from '../core/context/validation.ts';
import type { OrganizationGraph } from '../core/organization/registry.ts';
import { createHpccRuntime } from '../core/application/runtime.ts';

const tokens = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

const organization: OrganizationGraph = {
  organizationId: 'stratagem',
  positions: [
    { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all', 'trading'], capabilities: ['context:read'] },
    { id: 'trader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'], capabilities: ['context:compile'] },
    { id: 'engineer', departmentId: 'engineering', parentPositionId: null, jurisdiction: ['hpcc'], capabilities: ['context:compile'] },
  ],
};

const sources: RichContextSource[] = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'Owner governance rules apply.', positionIds: [], jurisdictions: [] },
  { id: 'owner-policy', version: '2', layer: 1, authority: 'APPROVED', required: false, text: 'Owner branch policy inherited by trading positions.', positionIds: ['owner'], jurisdictions: ['org:all'] },
  { id: 'trader-playbook', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'Trader strategy playbook.', positionIds: ['trader'], jurisdictions: ['trading'] },
  { id: 'playbook-dependency', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'Required dependency evidence for playbook.', positionIds: [], jurisdictions: ['trading'], dependencies: [] },
  { id: 'eval-checklist', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'Evaluation checklist for relevant tasks.', positionIds: [], jurisdictions: ['trading'], taskTags: ['evaluation'] },
  { id: 'archive-note', version: '1', layer: 4, authority: 'APPROVED', required: false, text: 'Unrelated archive note for background only.', positionIds: ['trader'], jurisdictions: ['trading'] },
  { id: 'engineer-runbook', version: '1', layer: 3, authority: 'APPROVED', required: false, text: 'Engineering runbook not visible to traders.', positionIds: ['engineer'], jurisdictions: ['hpcc'] },
];

// Declare the dependency after the source exists in registry validation.
function baseSources(): RichContextSource[] {
  return sources.map((source) => source.id === 'trader-playbook' ? { ...source, dependencies: ['playbook-dependency'] } : source);
}

test('context scope inherits ancestor positions and jurisdictions; siblings stay isolated', () => {
  const scope = resolveContextScope(organization, 'trader', 'trading');
  assert.deepEqual(scope.lineage, ['owner', 'trader']);
  assert.deepEqual(scope.effectiveJurisdictions, ['org:all', 'trading']);
  const inherited = evaluateSourceScope(sources.find((source) => source.id === 'owner-policy')!, scope);
  assert.deepEqual(inherited, { applicable: true, inherited: true });
  const traderOnly = evaluateSourceScope(sources.find((source) => source.id === 'engineer-runbook')!, scope);
  assert.deepEqual(traderOnly, { applicable: false, reason: 'position_out_of_scope' });
  const engineeringScope = resolveContextScope(organization, 'engineer', 'hpcc');
  assert.equal(evaluateSourceScope(sources.find((source) => source.id === 'owner-policy')!, engineeringScope).applicable, false);
});

test('progressive compilation includes mandatory, requested, dependencies and task tags with provenance', () => {
  const compiled = compileProgressiveContext(baseSources(), {
    id: 'task-eval', positionId: 'trader', jurisdiction: 'trading',
    requiredSourceIds: ['trader-playbook'], tokenBudget: 100, taskTags: ['evaluation'],
  }, tokens, { organization, now: 1000 });
  assert.deepEqual(compiled.included.map((item) => item.id), ['owner-rules', 'eval-checklist', 'playbook-dependency', 'trader-playbook']);
  assert.equal(compiled.included.find((item) => item.id === 'trader-playbook')?.loadReason, 'requested');
  assert.equal(compiled.included.find((item) => item.id === 'playbook-dependency')?.loadReason, 'dependency');
  assert.equal(compiled.included.find((item) => item.id === 'eval-checklist')?.loadReason, 'task-tag');
  assert.equal(compiled.manifestVersion, 'hpcc-context-v2');
  assert.equal(compiled.compilerVersion, 'hpcc-context-v1');
  assert.equal(verifyManifest(compiled.manifest), true);
  const archive = compiled.excluded.find((item) => item.id === 'archive-note');
  assert.equal(archive?.reason, 'not-requested');
  assert.equal(compiled.excluded.find((item) => item.id === 'engineer-runbook')?.reason, 'out-of-scope');
  assert.deepEqual(compiled.manifest.lineage, ['owner', 'trader']);
  assert.equal(compiled.manifest.included[0].provenance.digest.length, 64);
  assert.equal(compiled.accounting.mandatoryTokens + compiled.accounting.optionalTokens, compiled.accounting.totalTokens);
  assert.ok(compiled.accounting.totalTokens <= 100);
});

test('manifest id is deterministic and detects content tampering', () => {
  const assignment = { id: 'det', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['trader-playbook'], tokenBudget: 100 };
  const first = compileProgressiveContext(baseSources(), assignment, tokens, { organization, now: 500 });
  const second = compileProgressiveContext(baseSources(), assignment, tokens, { organization, now: 500 });
  assert.equal(first.manifest.manifestId, second.manifest.manifestId);
  const tampered = structuredClone(first.manifest);
  tampered.included[0].provenance.digest = '0'.repeat(64);
  assert.equal(verifyManifest(tampered), false);
});

test('deduplicates identical optional content by precedence and keeps mandatory sources', () => {
  const duplicateSources: RichContextSource[] = [
    { id: 'a-lower', version: '1', layer: 2, authority: 'APPROVED', required: false, text: 'shared guidance content', positionIds: [], jurisdictions: [] },
    { id: 'b-higher', version: '1', layer: 1, authority: 'APPROVED', required: false, text: 'shared guidance content', positionIds: [], jurisdictions: [] },
    { id: 'mandatory-1', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'mandatory rule', positionIds: [], jurisdictions: [] },
    { id: 'mandatory-2', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'mandatory rule', positionIds: [], jurisdictions: [] },
  ];
  const compiled = compileProgressiveContext(duplicateSources, {
    id: 'dedup', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['a-lower', 'b-higher'], tokenBudget: 100,
  }, tokens, { organization, now: 10 });
  assert.ok(compiled.included.some((item) => item.id === 'b-higher'));
  assert.ok(!compiled.included.some((item) => item.id === 'a-lower'));
  assert.equal(compiled.excluded.find((item) => item.id === 'a-lower')?.reason, 'duplicate');
  assert.ok(compiled.included.some((item) => item.id === 'mandatory-1'));
  assert.ok(compiled.included.some((item) => item.id === 'mandatory-2'));
  assert.equal(compiled.diagnostics.duplicateSources, 1);
});

test('resolves explicit conflicts by authority precedence and fails closed for mandatory conflicts', () => {
  const conflictSources: RichContextSource[] = [
    { id: 'high', version: '1', layer: 0, authority: 'APPROVED', required: false, text: 'authoritative rule', positionIds: [], jurisdictions: [], conflictsWith: ['low'] },
    { id: 'low', version: '9', layer: 4, authority: 'APPROVED', required: false, text: 'conflicting rule', positionIds: [], jurisdictions: [] },
  ];
  const compiled = compileProgressiveContext(conflictSources, {
    id: 'conflict', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['high', 'low'], tokenBudget: 100,
  }, tokens, { organization, now: 10 });
  assert.ok(compiled.included.some((item) => item.id === 'high'));
  assert.ok(!compiled.included.some((item) => item.id === 'low'));
  assert.equal(compiled.excluded.find((item) => item.id === 'low')?.reason, 'conflict');
  assert.equal(compiled.diagnostics.conflictResolutions.length, 1);

  const mandatoryConflict: RichContextSource[] = [
    { ...conflictSources[0], required: true },
    { ...conflictSources[1], required: true },
  ];
  assert.throws(() => compileProgressiveContext(mandatoryConflict, {
    id: 'conflict-mandatory', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: [], tokenBudget: 100,
  }, tokens, { organization, now: 10 }), /mandatory context conflict unresolved/);
});

test('supersession excludes predecessor and fails closed when a mandatory predecessor is superseded', () => {
  const superseding: RichContextSource[] = [
    { id: 'old', version: '1', layer: 1, authority: 'APPROVED', required: false, text: 'old guidance', positionIds: [], jurisdictions: [] },
    { id: 'new', version: '2', layer: 1, authority: 'APPROVED', required: true, text: 'new guidance', positionIds: [], jurisdictions: [], supersedes: ['old'] },
  ];
  const compiled = compileProgressiveContext(superseding, {
    id: 'super', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['old'], tokenBudget: 100,
  }, tokens, { organization, now: 10 });
  assert.ok(compiled.included.some((item) => item.id === 'new'));
  assert.ok(!compiled.included.some((item) => item.id === 'old'));
  assert.equal(compiled.excluded.find((item) => item.id === 'old')?.reason, 'superseded');
  assert.throws(() => compileProgressiveContext([
    { ...superseding[0], required: true },
    { ...superseding[1], required: true },
  ], { id: 'super-mandatory', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: [], tokenBudget: 100 }, tokens, { organization, now: 10 }), /superseded/);
});

test('expired sources are excluded or fail closed when mandatory', () => {
  const expiring: RichContextSource[] = [
    { ...sources[0], expiresAt: 50 },
  ];
  assert.throws(() => compileProgressiveContext(expiring, {
    id: 'expired-mandatory', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: [], tokenBudget: 100,
  }, tokens, { organization, now: 100 }), /mandatory source .* is stale/);
  const optionalExpired: RichContextSource[] = [
    sources[0], { ...sources[2], expiresAt: 50 },
  ];
  const compiled = compileProgressiveContext(optionalExpired, {
    id: 'expired-optional', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['trader-playbook'], tokenBudget: 100,
  }, tokens, { organization, now: 100 });
  assert.equal(compiled.excluded.find((item) => item.id === 'trader-playbook')?.reason, 'stale');
});

test('token budget excludes optional sources that do not fit and never drops mandatory controls', () => {
  const compiled = compileProgressiveContext(baseSources(), {
    id: 'budget', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['trader-playbook'], tokenBudget: 12,
  }, tokens, { organization, now: 100 });
  assert.ok(compiled.included.some((item) => item.id === 'owner-rules'));
  const budgetExcluded = compiled.excluded.filter((item) => item.reason === 'budget');
  assert.ok(budgetExcluded.length >= 1);
  assert.throws(() => compileProgressiveContext(baseSources(), {
    id: 'budget-mandatory', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: [], tokenBudget: 1,
  }, tokens, { organization, now: 100 }), /mandatory context exceeds token budget/);
});

test('context engine caches compilations, validates versioned updates and supports invalidation/refresh', () => {
  let now = 1000;
  const engine = new ContextEngine({ sources: baseSources(), countTokens: tokens, organization, clock: () => now });
  const assignment = { id: 'engine-task', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['trader-playbook'], tokenBudget: 100 };
  const first = engine.compile(assignment);
  const second = engine.compile(assignment);
  assert.equal(first.manifest.manifestId, second.manifest.manifestId);
  assert.equal(engine.diagnostics().cacheHits, 1);

  assert.throws(() => engine.upsertSource({ ...sources[2], version: '1' }), /version must change/);
  assert.throws(() => engine.upsertSource({ ...sources[2], version: '0' }), /version must increase/);
  engine.upsertSource({ ...sources[2], version: '2', text: 'Trader strategy playbook updated.' });
  const updated = engine.compile(assignment);
  assert.equal(updated.included.find((item) => item.id === 'trader-playbook')?.version, '2');
  assert.notEqual(updated.manifest.manifestId, first.manifest.manifestId);

  engine.invalidateSource('eval-checklist', 'policy-review');
  assert.equal(engine.isInvalidated('eval-checklist'), true);
  const afterInvalidate = engine.compile({ ...assignment, taskTags: ['evaluation'] });
  assert.equal(afterInvalidate.excluded.find((item) => item.id === 'eval-checklist')?.reason, 'invalidated');
  engine.refreshSource('eval-checklist');
  const afterRefresh = engine.compile({ ...assignment, taskTags: ['evaluation'] });
  assert.ok(afterRefresh.included.some((item) => item.id === 'eval-checklist'));

  engine.invalidateSource('owner-rules', 'emergency');
  assert.throws(() => engine.compile(assignment), /mandatory source owner-rules is invalidated/);
  now = 2000;
  engine.refreshSource('owner-rules');
  assert.ok(engine.compile(assignment).included.some((item) => item.id === 'owner-rules'));
  assert.equal(engine.diagnostics().refreshes, 2);
});

test('dynamic inter-agent transfer re-scopes context and preserves provenance and mandatory controls', () => {
  const engine = new ContextEngine({ sources: baseSources(), countTokens: tokens, organization, clock: () => 500 });
  const traderContext = engine.compile({
    id: 'trader-task', positionId: 'trader', jurisdiction: 'trading', requiredSourceIds: ['trader-playbook'], tokenBudget: 100,
  });
  const transferred = engine.transfer(traderContext, { positionId: 'engineer', jurisdiction: 'hpcc' });
  assert.equal(transferred.manifest.transferredFrom?.positionId, 'trader');
  assert.ok(transferred.included.some((item) => item.id === 'owner-rules'));
  assert.ok(!transferred.included.some((item) => item.id === 'trader-playbook'));
  assert.equal(transferred.excluded.find((item) => item.id === 'trader-playbook')?.reason, 'out-of-scope');
  const transferredPlaybook = transferred.manifest.assignmentId;
  assert.match(transferredPlaybook, /transfer:engineer:hpcc/);
});

test('runtime uses the progressive context engine with diagnostics and durable manifest payload', async () => {
  const writes: Array<{ record: { namespace: string; id: string; payload: { context?: { manifestVerified?: boolean } } }; version: number | null }> = [];
  const runtime = createHpccRuntime({
    tenantId: 'stratagem', organization, contextSources: baseSources(), countTokens: tokens,
    stateStore: {
      async save(record: { tenantId: string; namespace: string; id: string; payload: unknown }, expectedVersion: number | null) {
        writes.push({ record: record as { namespace: string; id: string; payload: { context?: { manifestVerified?: boolean } } }, version: expectedVersion });
        return { tenantId: record.tenantId, namespace: record.namespace, id: record.id, payload: record.payload, version: 1 };
      },
    },
  });
  const prepared = await runtime.compileAndPersistAssignment({
    id: 'persisted-progressive', positionId: 'trader', jurisdiction: 'trading',
    requiredSourceIds: ['trader-playbook'], tokenBudget: 100,
  });
  assert.equal(prepared.context.manifestVersion, 'hpcc-context-v2');
  assert.equal(verifyManifest(prepared.context.manifest), true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].record.payload.context?.manifestVerified, true);
  assert.equal(runtime.contextDiagnostics().compilations, 1);

  runtime.upsertContextSource({ ...sources[2], version: '3', text: 'Trader strategy playbook refreshed.' });
  const recompiled = runtime.compileAssignment({
    id: 'persisted-progressive', positionId: 'trader', jurisdiction: 'trading',
    requiredSourceIds: ['trader-playbook'], tokenBudget: 100,
  });
  assert.equal(recompiled.included.find((item) => item.id === 'trader-playbook')?.version, '3');
  assert.equal(runtime.contextDiagnostics().sources, sources.length);
});
