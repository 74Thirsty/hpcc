import { createHash } from 'node:crypto';
import type { CompiledContext, ContextAssignment, ContextExclusion, ContextManifestItem, ContextSourceDefinition, TokenCounter } from './compiler.ts';
import { accountTokens, safeTokenCount, type ContextTokenAccounting } from './budget.ts';
import { resolveContextScope, type ContextScope } from './inheritance.ts';
import { createProvenanceRecord, sourceDigest } from './provenance.ts';
import { buildContextManifest, type ContextManifest } from './manifest.ts';
import { compareContextVersions, retrieveContext, type RetrievalDiagnostics, type RetrievedCandidate } from './retrieval.ts';
import { validateProgressiveAssignment, validateRichSource, validateSourceRegistry, type ProgressiveAssignment, type RichContextSource } from './validation.ts';
import type { OrganizationGraph } from '../organization/registry.ts';

export interface ProgressiveCompiledContext extends CompiledContext {
  manifestVersion: 'hpcc-context-v2';
  manifest: ContextManifest;
  accounting: ContextTokenAccounting;
  diagnostics: RetrievalDiagnostics;
  included: Array<ContextManifestItem & { digest: string; loadReason: ContextManifest['included'][number]['loadReason']; inherited: boolean }>;
  excluded: ContextExclusion[];
}

export interface CompileProgressiveOptions {
  organization?: OrganizationGraph;
  now?: number;
  invalidated?: ReadonlyMap<string, string>;
  provider?: string;
  model?: string;
}

function render(sources: readonly RichContextSource[]): string {
  return sources.map((source) => `[${source.id}@${source.version}]\n${source.text}`).join('\n\n');
}

const LOAD_REASON_ORDER: Record<RetrievedCandidate['loadReason'], number> = {
  mandatory: 0, requested: 1, dependency: 2, 'task-tag': 3,
};

/** Compile progressive context with provenance, dedup, conflicts, budget ledger and manifest. */
export function compileProgressiveContext(
  sources: readonly ContextSourceDefinition[],
  assignment: ProgressiveAssignment,
  countTokens: TokenCounter,
  options: CompileProgressiveOptions = {},
): ProgressiveCompiledContext {
  validateProgressiveAssignment(assignment);
  if (typeof countTokens !== 'function') throw new Error('token counter is required');
  const now = options.now ?? Date.now();
  if (!Number.isFinite(now)) throw new Error('context compile clock is invalid');
  const scope: ContextScope = options.organization
    ? resolveContextScope(options.organization, assignment.positionId, assignment.jurisdiction)
    : {
      positionId: assignment.positionId,
      jurisdiction: assignment.jurisdiction,
      lineage: [assignment.positionId],
      effectiveJurisdictions: [assignment.jurisdiction],
    };
  const retrieved = retrieveContext(sources, assignment, scope, { now, invalidated: options.invalidated });
  const byId = new Map((sources as readonly RichContextSource[]).map((source) => [source.id, source]));
  const mandatory = retrieved.candidates.filter((candidate) => candidate.loadReason === 'mandatory');
  const optional = retrieved.candidates
    .filter((candidate) => candidate.loadReason !== 'mandatory')
    .sort((left, right) =>
      LOAD_REASON_ORDER[left.loadReason] - LOAD_REASON_ORDER[right.loadReason] ||
      left.source.layer - right.source.layer ||
      left.source.id.localeCompare(right.source.id));

  const mandatoryText = render(mandatory.map((candidate) => candidate.source));
  const mandatoryTokens = safeTokenCount(mandatoryText, countTokens);
  if (mandatoryTokens > assignment.tokenBudget) throw new Error('mandatory context exceeds token budget');

  const accepted: RetrievedCandidate[] = [...mandatory];
  const exclusions: ContextExclusion[] = retrieved.exclusions.map((item) => ({
    id: item.sourceId,
    version: item.version,
    reason: item.reason,
    ...(item.detail === undefined ? {} : { detail: item.detail }),
  }));

  // Budget admission is incremental over the complete rendered text so that
  // separators are counted exactly. Mandatory sources are never displaced.
  let acceptedText = mandatoryText;
  let mandatoryPortion = mandatoryTokens;
  for (const candidate of optional) {
    const candidateText = `[${candidate.source.id}@${candidate.source.version}]\n${candidate.source.text}`;
    const proposed = accepted.length === 0
      ? candidateText
      : `${acceptedText}\n\n${candidateText}`;
    const proposedTokens = safeTokenCount(proposed, countTokens);
    if (proposedTokens <= assignment.tokenBudget) {
      accepted.push(candidate);
      acceptedText = proposed;
    } else {
      exclusions.push({ id: candidate.source.id, version: candidate.source.version, reason: 'budget' });
    }
  }
  if (accepted.length === 0) {
    acceptedText = '';
  } else {
    // Re-render in canonical layer/id order for deterministic model input.
    accepted.sort((left, right) => left.source.layer - right.source.layer || left.source.id.localeCompare(right.source.id));
    acceptedText = render(accepted.map((candidate) => candidate.source));
  }
  const totalTokens = safeTokenCount(acceptedText, countTokens);
  const mandatoryFinal = accepted.filter((candidate) => candidate.loadReason === 'mandatory');
  const mandatoryFinalTokens = mandatoryFinal.length === 0 ? 0 : safeTokenCount(render(mandatoryFinal.map((candidate) => candidate.source)), countTokens);
  mandatoryPortion = mandatoryFinalTokens;
  const accounting = accountTokens({
    mandatoryTokens: mandatoryPortion,
    optionalTokens: Math.max(0, totalTokens - mandatoryPortion),
    budget: assignment.tokenBudget,
  });
  const generatedAt = now;
  const included = accepted.map((candidate) => {
    const source = candidate.source;
    const tokenCount = safeTokenCount(`[${source.id}@${source.version}]\n${source.text}`, countTokens);
    const loadReason = assignment.transferFrom && candidate.loadReason === 'requested' ? 'transferred' as const : candidate.loadReason;
    const provenance = createProvenanceRecord({
      source,
      loadReason,
      inherited: candidate.inherited,
      scope: { positionId: scope.positionId, jurisdiction: scope.jurisdiction, lineage: scope.lineage },
      retrievedAt: generatedAt,
    });
    return {
      id: source.id,
      version: source.version,
      layer: source.layer,
      tokenCount,
      digest: candidate.digest,
      loadReason,
      inherited: candidate.inherited,
      provenance,
    };
  });
  const manifest = buildContextManifest({
    assignmentId: assignment.id,
    positionId: scope.positionId,
    jurisdiction: scope.jurisdiction,
    lineage: scope.lineage,
    generatedAt,
    compilerVersion: 'hpcc-context-v1',
    ...(options.provider === undefined ? {} : { provider: options.provider }),
    ...(options.model === undefined ? {} : { model: options.model }),
    included,
    excluded: exclusions,
    accounting,
    sourceVersions: Object.fromEntries(accepted.map((candidate) => [candidate.source.id, candidate.source.version])),
    textDigest: createHash('sha256').update(acceptedText).digest('hex'),
    diagnostics: retrieved.diagnostics,
    ...(assignment.transferFrom === undefined ? {} : { transferredFrom: assignment.transferFrom }),
  });
  void byId;
  void sourceDigest;
  return {
    text: acceptedText,
    included,
    excluded: exclusions,
    totalTokens,
    compilerVersion: 'hpcc-context-v1',
    manifestVersion: 'hpcc-context-v2',
    manifest,
    accounting,
    diagnostics: retrieved.diagnostics,
  };
}

export interface ContextEngineOptions {
  sources: readonly ContextSourceDefinition[];
  countTokens: TokenCounter;
  organization?: OrganizationGraph;
  clock?: () => number;
  provider?: string;
  model?: string;
}

export interface ContextEngineDiagnostics {
  sources: number;
  compilations: number;
  cacheHits: number;
  invalidations: number;
  refreshes: number;
  activeInvalidations: number;
  lastManifestId?: string;
}

/** Stateful context engine with source versioning, cache, invalidation and refresh. */
export class ContextEngine {
  private readonly sources = new Map<string, RichContextSource>();
  private readonly invalidated = new Map<string, string>();
  private readonly cache = new Map<string, ProgressiveCompiledContext>();
  private readonly countTokens: TokenCounter;
  private readonly organization?: OrganizationGraph;
  private readonly clock: () => number;
  private readonly provider?: string;
  private readonly model?: string;
  private compilations = 0;
  private cacheHits = 0;
  private invalidationCount = 0;
  private refreshCount = 0;
  private lastManifestId?: string;

  constructor(options: ContextEngineOptions) {
    if (!options || !Array.isArray(options.sources) || typeof options.countTokens !== 'function') {
      throw new Error('context engine requires sources and token counter');
    }
    for (const source of validateSourceRegistry(options.sources as readonly RichContextSource[])) {
      this.sources.set(source.id, source);
    }
    this.countTokens = options.countTokens;
    this.organization = options.organization;
    this.clock = options.clock ?? (() => Date.now());
    this.provider = options.provider;
    this.model = options.model;
  }

  listSources(): RichContextSource[] {
    return [...this.sources.values()]
      .sort((left, right) => left.layer - right.layer || left.id.localeCompare(right.id))
      .map((source) => structuredClone(source));
  }

  getSource(id: string): RichContextSource | null {
    const source = this.sources.get(id);
    return source ? structuredClone(source) : null;
  }

  compile(assignment: ProgressiveAssignment): ProgressiveCompiledContext {
    validateProgressiveAssignment(assignment);
    this.compilations += 1;
    const now = this.clock();
    if (!Number.isFinite(now)) throw new Error('context engine clock is invalid');
    const signature = this.cacheSignature(assignment);
    const cached = this.cache.get(signature);
    if (cached) {
      this.cacheHits += 1;
      return structuredClone(cached);
    }
    const compiled = compileProgressiveContext([...this.sources.values()], assignment, this.countTokens, {
      now,
      invalidated: this.invalidated,
      ...(this.organization === undefined ? {} : { organization: this.organization }),
      ...(this.provider === undefined ? {} : { provider: this.provider }),
      ...(this.model === undefined ? {} : { model: this.model }),
    });
    this.cache.set(signature, structuredClone(compiled));
    this.lastManifestId = compiled.manifest.manifestId;
    return compiled;
  }

  upsertSource(source: RichContextSource): void {
    validateRichSource(source);
    const existing = this.sources.get(source.id);
    if (existing) {
      if (source.version === existing.version) throw new Error(`context source version must change on upsert: ${source.id}`);
      if (compareContextVersions(source.version, existing.version) <= 0) {
        throw new Error(`context source version must increase: ${source.id}`);
      }
    }
    this.sources.set(source.id, structuredClone(source));
    this.invalidated.delete(source.id);
    this.cache.clear();
  }

  invalidateSource(id: string, reason = 'manual-invalidation'): void {
    if (!this.sources.has(id)) throw new Error(`unknown context source: ${id}`);
    this.invalidated.set(id, reason);
    this.invalidationCount += 1;
    this.cache.clear();
  }

  refreshSource(id: string, updated?: RichContextSource): RichContextSource {
    if (!this.sources.has(id)) throw new Error(`unknown context source: ${id}`);
    if (updated) {
      if (updated.id !== id) throw new Error('refresh source id mismatch');
      this.upsertSource(updated);
    }
    this.invalidated.delete(id);
    this.refreshCount += 1;
    this.cache.clear();
    return this.getSource(id)!;
  }

  isInvalidated(id: string): boolean {
    return this.invalidated.has(id);
  }

  transfer(compiled: ProgressiveCompiledContext, destination: { positionId: string; jurisdiction: string }): ProgressiveCompiledContext {
    if (!compiled?.manifest || !destination?.positionId || !destination?.jurisdiction) {
      throw new Error('context transfer requires a compiled manifest and destination scope');
    }
    const transferAssignment: ProgressiveAssignment = {
      id: `${compiled.manifest.assignmentId}:transfer:${destination.positionId}:${destination.jurisdiction}`,
      positionId: destination.positionId,
      jurisdiction: destination.jurisdiction,
      requiredSourceIds: compiled.included.filter((item) => item.loadReason !== 'mandatory').map((item) => item.id),
      tokenBudget: compiled.accounting.budget,
      transferFrom: { positionId: compiled.manifest.positionId, jurisdiction: compiled.manifest.jurisdiction },
    };
    return this.compile(transferAssignment);
  }

  diagnostics(): ContextEngineDiagnostics {
    return {
      sources: this.sources.size,
      compilations: this.compilations,
      cacheHits: this.cacheHits,
      invalidations: this.invalidationCount,
      refreshes: this.refreshCount,
      activeInvalidations: this.invalidated.size,
      ...(this.lastManifestId === undefined ? {} : { lastManifestId: this.lastManifestId }),
    };
  }

  private cacheSignature(assignment: ProgressiveAssignment): string {
    const invalidation = [...this.invalidated.entries()].sort(([left], [right]) => left.localeCompare(right));
    return JSON.stringify({
      id: assignment.id,
      positionId: assignment.positionId,
      jurisdiction: assignment.jurisdiction,
      required: [...assignment.requiredSourceIds].sort(),
      budget: assignment.tokenBudget,
      tags: [...(assignment.taskTags ?? [])].sort(),
      transferFrom: assignment.transferFrom ?? null,
      sources: [...this.sources.values()].map((source) => [source.id, source.version]).sort(),
      invalidation,
    });
  }
}
