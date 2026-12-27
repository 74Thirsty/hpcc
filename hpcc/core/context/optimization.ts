import type { ContextSourceDefinition, TokenCounter } from './compiler.ts';
import { safeTokenCount } from './budget.ts';
import { compileProgressiveContext } from './progressive-loader.ts';
import { evaluateSourceScope, resolveContextScope } from './inheritance.ts';
import { validateSourceRegistry, type ProgressiveAssignment, type RichContextSource } from './validation.ts';
import type { OrganizationGraph } from '../organization/registry.ts';

export interface ContextOptimizationFixture {
  id: string;
  organization?: OrganizationGraph;
  sources: readonly ContextSourceDefinition[];
  assignment: ProgressiveAssignment;
}

export interface ConventionalContextResult {
  text: string;
  included: string[];
  totalTokens: number;
}

/** Naive baseline: every approved registered source is loaded into every task. */
export function loadConventionalContext(
  sources: readonly ContextSourceDefinition[],
  assignment: ProgressiveAssignment,
  countTokens: TokenCounter,
): ConventionalContextResult {
  const validated = validateSourceRegistry(sources as readonly RichContextSource[]);
  const included = validated.filter((source) => source.authority === 'APPROVED');
  const text = included.map((source) => `[${source.id}@${source.version}]\n${source.text}`).join('\n\n');
  return {
    text,
    included: included.map((source) => source.id),
    totalTokens: safeTokenCount(text, countTokens),
  };
}

export interface ContextOptimizationTaskResult {
  taskId: string;
  conventionalTokens: number;
  progressiveTokens: number;
  reduction: number;
  conventionalIncluded: string[];
  progressiveIncluded: string[];
  mandatoryRetained: boolean;
  requiredContextRetained: boolean;
  capabilityPreserved: boolean;
  manifestId: string;
}

export interface ContextOptimizationReport {
  benchmarkVersion: 'hpcc-context-benchmark-v1';
  baseline: 'all-approved-registered-sources';
  tokenization: 'injected-token-counter';
  fixtureCount: number;
  measuredAt: number;
  conventionalTokens: number;
  progressiveTokens: number;
  reduction: number;
  meanReduction: number;
  minReduction: number;
  capabilityPreserved: boolean;
  tasks: ContextOptimizationTaskResult[];
}

function requiredSourceClosure(sources: readonly RichContextSource[], assignment: ProgressiveAssignment, organization?: OrganizationGraph): string[] {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const scope = organization
    ? resolveContextScope(organization, assignment.positionId, assignment.jurisdiction)
    : { positionId: assignment.positionId, jurisdiction: assignment.jurisdiction, lineage: [assignment.positionId], effectiveJurisdictions: [assignment.jurisdiction] };
  const required = new Set<string>();
  for (const source of sources) {
    if (source.required && source.authority === 'APPROVED' && evaluateSourceScope(source, scope).applicable) required.add(source.id);
  }
  const tags = new Set(assignment.taskTags ?? []);
  for (const source of sources) {
    if (source.authority === 'APPROVED' && evaluateSourceScope(source, scope).applicable &&
        (assignment.requiredSourceIds.includes(source.id) || (source.taskTags ?? []).some((tag) => tags.has(tag)))) {
      required.add(source.id);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...required]) {
      const source = byId.get(id);
      for (const dependency of source?.dependencies ?? []) {
        if (!required.has(dependency)) {
          required.add(dependency);
          changed = true;
        }
      }
    }
  }
  return [...required].sort();
}

/**
 * Compare progressive context compilation against naive all-source loading.
 * Capability preservation requires every mandatory or task-required source to
 * remain included; unrelated optional sources may be excluded to save tokens.
 */
export function benchmarkContextOptimization(
  fixtures: readonly ContextOptimizationFixture[],
  countTokens: TokenCounter,
  options: { measuredAt?: number } = {},
): ContextOptimizationReport {
  if (!Array.isArray(fixtures) || fixtures.length === 0) throw new Error('context benchmark requires at least one fixture');
  const measuredAt = options.measuredAt ?? Date.now();
  const tasks: ContextOptimizationTaskResult[] = [];
  for (const fixture of fixtures) {
    if (!fixture || typeof fixture.id !== 'string' || fixture.id.trim() === '') throw new Error('invalid benchmark fixture');
    const conventional = loadConventionalContext(fixture.sources, fixture.assignment, countTokens);
    const progressive = compileProgressiveContext(fixture.sources, fixture.assignment, countTokens, {
      ...(fixture.organization === undefined ? {} : { organization: fixture.organization }),
      now: measuredAt,
    });
    const required = requiredSourceClosure(fixture.sources as readonly RichContextSource[], fixture.assignment, fixture.organization);
    const progressiveIds = new Set(progressive.included.map((item) => item.id));
    const conventionalMandatory = validateSourceRegistry(fixture.sources as readonly RichContextSource[])
      .filter((source) => source.required && source.authority === 'APPROVED')
      .map((source) => source.id);
    const mandatoryRetained = conventionalMandatory.every((id) => progressiveIds.has(id));
    const requiredContextRetained = required.every((id) => progressiveIds.has(id));
    const capabilityPreserved = mandatoryRetained && requiredContextRetained;
    const reduction = conventional.totalTokens === 0 ? 0 : (conventional.totalTokens - progressive.totalTokens) / conventional.totalTokens;
    tasks.push({
      taskId: fixture.id,
      conventionalTokens: conventional.totalTokens,
      progressiveTokens: progressive.totalTokens,
      reduction,
      conventionalIncluded: conventional.included,
      progressiveIncluded: progressive.included.map((item) => item.id),
      mandatoryRetained,
      requiredContextRetained,
      capabilityPreserved,
      manifestId: progressive.manifest.manifestId,
    });
  }
  const conventionalTokens = tasks.reduce((sum, task) => sum + task.conventionalTokens, 0);
  const progressiveTokens = tasks.reduce((sum, task) => sum + task.progressiveTokens, 0);
  const reduction = conventionalTokens === 0 ? 0 : (conventionalTokens - progressiveTokens) / conventionalTokens;
  return {
    benchmarkVersion: 'hpcc-context-benchmark-v1',
    baseline: 'all-approved-registered-sources',
    tokenization: 'injected-token-counter',
    fixtureCount: tasks.length,
    measuredAt,
    conventionalTokens,
    progressiveTokens,
    reduction,
    meanReduction: tasks.reduce((sum, task) => sum + task.reduction, 0) / tasks.length,
    minReduction: Math.min(...tasks.map((task) => task.reduction)),
    capabilityPreserved: tasks.every((task) => task.capabilityPreserved),
    tasks,
  };
}
