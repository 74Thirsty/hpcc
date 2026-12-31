import type { TokenCounter } from '../core/context/compiler.ts';
import { benchmarkContextOptimization, type ContextOptimizationFixture, type ContextOptimizationReport } from '../core/context/optimization.ts';

export const FROZEN_CONTEXT_BENCHMARK_FIXTURES: readonly ContextOptimizationFixture[] = (() => {
  const organization = {
    organizationId: 'stratagem',
    positions: [
      { id: 'owner', departmentId: 'executive', parentPositionId: null, jurisdiction: ['org:all', 'trading'], capabilities: ['context:read', 'authority:approve'] },
      { id: 'trader', departmentId: 'trading', parentPositionId: 'owner', jurisdiction: ['trading'], capabilities: ['context:compile', 'strategy:evaluate', 'risk:evaluate'] },
    ],
  };
  const sources = [
    { id: 'owner-governance', version: '2', layer: 0, authority: 'APPROVED' as const, required: true, text: 'Owner restrictions: preserve capital and never bypass governance approval.', positionIds: [], jurisdictions: [] },
    { id: 'trading-risk-policy', version: '3', layer: 1, authority: 'APPROVED' as const, required: true, text: 'Risk policy: enforce position limits, stop losses and verified broker capabilities.', positionIds: ['owner'], jurisdictions: ['trading'] },
    { id: 'strategy-playbook-001', version: '1', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Adaptive moving average entry, invalidation and evidence requirements.', positionIds: ['trader'], jurisdictions: ['trading'] },
    { id: 'strategy-playbook-002', version: '1', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Breakout continuation confirmation rules and failure handling.', positionIds: ['trader'], jurisdictions: ['trading'] },
    { id: 'asset-equity-rules', version: '1', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Equity market hours, minimum order quantity and settlement facts.', positionIds: ['trader'], jurisdictions: ['trading'] },
    { id: 'broker-capability-index', version: '1', layer: 2, authority: 'APPROVED' as const, required: false, text: 'Verified broker order types, fee schedule references and connectivity state.', positionIds: ['trader'], jurisdictions: ['trading'] },
    ...Array.from({ length: 28 }, (_, index) => ({
      id: `archive-note-${String(index + 1).padStart(2, '0')}`,
      version: '1',
      layer: 4,
      authority: 'APPROVED' as const,
      required: false,
      text: `Historical archive note ${index + 1} covering unrelated research and legacy operating detail for background reading.`,
      positionIds: ['trader'],
      jurisdictions: ['trading'],
    })),
    { id: 'other-desk-context', version: '1', layer: 3, authority: 'APPROVED' as const, required: false, text: 'Unrelated department context that should never enter the trading task.', positionIds: [], jurisdictions: ['engineering'] },
  ];
  return [
    {
      id: 'trader-momentum-evaluation',
      organization,
      sources,
      assignment: {
        id: 'bench-task-001',
        positionId: 'trader',
        jurisdiction: 'trading',
        requiredSourceIds: ['strategy-playbook-001'],
        tokenBudget: 120,
        taskTags: ['evaluation'],
      },
    },
    {
      id: 'trader-breakout-evaluation',
      organization,
      sources: [...sources, {
        id: 'evaluation-checklist', version: '1', layer: 2, authority: 'APPROVED' as const, required: false,
        text: 'Evaluation checklist: require source versions, stale-data checks and reconciled risk evidence.',
        positionIds: ['trader'], jurisdictions: ['trading'], taskTags: ['evaluation'],
      }],
      assignment: {
        id: 'bench-task-002',
        positionId: 'trader',
        jurisdiction: 'trading',
        requiredSourceIds: ['strategy-playbook-002', 'asset-equity-rules', 'broker-capability-index'],
        tokenBudget: 150,
        taskTags: ['evaluation'],
      },
    },
  ];
})();

export function runFrozenContextBenchmark(
  countTokens: TokenCounter = (text) => text.trim() ? text.trim().split(/\s+/).length : 0,
  measuredAt = Date.now(),
): ContextOptimizationReport {
  return benchmarkContextOptimization(FROZEN_CONTEXT_BENCHMARK_FIXTURES, countTokens, { measuredAt });
}
