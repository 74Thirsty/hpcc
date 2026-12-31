export { benchmarkContextOptimization } from '../core/context/optimization.ts';
export type {
  ContextOptimizationFixture,
  ContextOptimizationReport,
  ContextOptimizationTaskResult,
} from '../core/context/optimization.ts';

export function summarizeContextBenchmark(report: {
  conventionalTokens: number;
  progressiveTokens: number;
  reduction: number;
  capabilityPreserved: boolean;
}): string {
  const percent = (report.reduction * 100).toFixed(2);
  return `${report.conventionalTokens} -> ${report.progressiveTokens} tokens (${percent}% reduction; capabilityPreserved=${report.capabilityPreserved})`;
}
