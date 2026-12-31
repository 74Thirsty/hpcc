export { compileContext } from './compiler.ts';
export type {
  CompiledContext,
  ContextAssignment,
  ContextExclusion,
  ContextManifestItem,
  ContextSourceDefinition,
  TokenCounter,
} from './compiler.ts';
export { resolveContextScope, evaluateSourceScope } from './inheritance.ts';
export type { ContextScope, ScopeApplicability } from './inheritance.ts';
export { sourceDigest, createProvenanceRecord } from './provenance.ts';
export type { ContextLoadReason, ContextProvenanceRecord, ContextProvenanceScope } from './provenance.ts';
export { safeTokenCount, accountTokens, TokenBudgetLedger } from './budget.ts';
export type { ContextTokenAccounting } from './budget.ts';
export { validateRichSource, validateProgressiveAssignment, validateSourceRegistry } from './validation.ts';
export type { RichContextSource, ProgressiveAssignment } from './validation.ts';
export { retrieveContext, compareContextPrecedence, compareContextVersions } from './retrieval.ts';
export type { RetrievedCandidate, RetrievedExclusion, RetrievalDiagnostics, RetrievalResult, ExclusionReason } from './retrieval.ts';
export { buildContextManifest, verifyManifest, extractManifestProvenance, manifestSourceIds, assertManifestSources } from './manifest.ts';
export type { ContextManifest, ContextManifestIncludedItem, ContextManifestExclusion } from './manifest.ts';
export { compileProgressiveContext, ContextEngine } from './progressive-loader.ts';
export type { ProgressiveCompiledContext, ContextEngineOptions, ContextEngineDiagnostics, CompileProgressiveOptions } from './progressive-loader.ts';
export { benchmarkContextOptimization, loadConventionalContext } from './optimization.ts';
export type { ContextOptimizationFixture, ContextOptimizationTaskResult, ContextOptimizationReport, ConventionalContextResult } from './optimization.ts';
