import { compileContext, type ContextAssignment, type ContextSourceDefinition, type CompiledContext, type TokenCounter } from '../context/compiler.ts';
import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import { parseRuntimeConfig } from './config.ts';
import type { StateRecord, StateWrite } from '../persistence/state-store.ts';
import { detectAdaptiveMovingAverages, type AdaptiveInput, type AdaptiveResult } from '../trading/strategies/adaptive-moving-averages.ts';
import { detectBreakoutContinuation, type BreakoutInput, type BreakoutResult } from '../trading/strategies/breakout-continuation.ts';
import { detectDca, type DcaInput, type DcaResult } from '../trading/strategies/dca.ts';
import { detectElliottWaveProxy, type ElliottWaveInput, type ElliottWaveResult } from '../trading/strategies/elliott-wave-proxy.ts';
import { detectFibonacciRetracement, type FibonacciInput, type FibonacciResult } from '../trading/strategies/fibonacci-retracement.ts';
import { detectGridTrading, type GridInput, type GridResult } from '../trading/strategies/grid-trading.ts';
import { getStrategyDefinition, listStrategyDefinitions } from '../trading/strategies/catalog.ts';

export interface RuntimeStateStore {
  save(record: StateWrite<unknown>, expectedVersion: number | null): Promise<StateRecord<unknown>>;
}

export interface HpccRuntimeOptions {
  organization: OrganizationGraph;
  tenantId?: string;
  contextSources: readonly ContextSourceDefinition[];
  countTokens: TokenCounter;
  stateStore?: RuntimeStateStore;
}

export interface HpccRuntime {
  health(): { status: 'READY'; organizationId: string; positions: number; contextSources: number; strategyCatalog: { total: number; integrated: number; policyOnly: number; notImplemented: number } };
  compileAssignment(assignment: ContextAssignment): CompiledContext;
  evaluateStrategy(positionId: string, jurisdiction: string, strategyId: string, input: AdaptiveInput | BreakoutInput | DcaInput | ElliottWaveInput | FibonacciInput | GridInput): AdaptiveResult | BreakoutResult | DcaResult | ElliottWaveResult | FibonacciResult | GridResult;
  compileAndPersistAssignment(assignment: ContextAssignment): Promise<{ context: CompiledContext; record: StateRecord<unknown> }>;
}

/** Canonical runtime boundary for validated organization-bound context compilation. */
export function createHpccRuntime(options: HpccRuntimeOptions): HpccRuntime {
  if (!options || typeof options !== 'object') throw new Error('runtime options are required');
  const validation = validateOrganizationGraph(options.organization);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  const tenantId = options.tenantId ?? options.organization.organizationId;
  if (typeof tenantId !== 'string' || tenantId.trim() === '') throw new Error('runtime tenant id is required');
  if (!Array.isArray(options.contextSources) || typeof options.countTokens !== 'function') {
    throw new Error('runtime context sources and token counter are required');
  }
  const positions = new Map(options.organization.positions.map((position) => [position.id, position]));
  const catalog = listStrategyDefinitions();
  const strategyCatalog = {
    total: catalog.length,
    integrated: catalog.filter((entry) => entry.status === 'INTEGRATED').length,
    policyOnly: catalog.filter((entry) => entry.status === 'POLICY_ONLY').length,
    notImplemented: catalog.filter((entry) => entry.status === 'NOT_IMPLEMENTED').length,
  };
  return {
    health() {
      return {
        status: 'READY',
        organizationId: options.organization.organizationId,
        positions: options.organization.positions.length,
        contextSources: options.contextSources.length,
        strategyCatalog,
      };
    },
    compileAssignment(assignment) {
      const position = positions.get(assignment?.positionId);
      if (!position) throw new Error(`unknown position id: ${assignment?.positionId ?? ''}`);
      if (!position.jurisdiction.includes(assignment.jurisdiction)) {
        throw new Error(`assignment jurisdiction is not granted to position ${position.id}`);
      }
      return compileContext(options.contextSources, assignment, options.countTokens);
    },
    evaluateStrategy(positionId, jurisdiction, strategyId, input) {
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) {
        throw new Error(`strategy evaluation jurisdiction is not granted to position ${position.id}`);
      }
      if (!position.capabilities.includes('strategy:evaluate')) {
        throw new Error(`position ${position.id} lacks strategy:evaluate capability`);
      }
      const definition = getStrategyDefinition(strategyId);
      if (!definition) throw new Error(`unknown strategy: ${strategyId}`);
      if (definition.status === 'NOT_IMPLEMENTED') throw new Error(`strategy is not implemented: ${strategyId}`);
      if (strategyId === 'adv_adaptive_moving_averages') {
        return detectAdaptiveMovingAverages(input as AdaptiveInput);
      }
      if (strategyId === 'adv_breakout_continuation') {
        return detectBreakoutContinuation(input as BreakoutInput);
      }
      if (strategyId === 'adv_dca') return detectDca(input as DcaInput);
      if (strategyId === 'adv_elliott_wave_analysis') return detectElliottWaveProxy(input as ElliottWaveInput);
      if (strategyId === 'adv_fibonacci_retracement') return detectFibonacciRetracement(input as FibonacciInput);
      if (strategyId === 'adv_grid_trading') return detectGridTrading(input as GridInput);
      throw new Error(`unknown or unimplemented strategy: ${strategyId}`);
    },
    async compileAndPersistAssignment(assignment) {
      if (!options.stateStore) throw new Error('durable state store is not configured');
      const context = this.compileAssignment(assignment);
      const record: StateWrite<unknown> = {
        tenantId,
        namespace: 'assignments',
        id: assignment.id,
        payload: {
          assignmentId: assignment.id,
          positionId: assignment.positionId,
          jurisdiction: assignment.jurisdiction,
          context: { included: context.included, excluded: context.excluded, totalTokens: context.totalTokens, compilerVersion: context.compilerVersion },
          preparedAt: new Date().toISOString(),
        },
      };
      const saved = await options.stateStore.save(record, null);
      return { context, record: saved };
    },
  };
}

export function createHpccRuntimeFromConfig(value: unknown, countTokens: TokenCounter, stateStore?: RuntimeStateStore): HpccRuntime {
  const config = parseRuntimeConfig(value);
  return createHpccRuntime({
    tenantId: config.tenantId,
    organization: config.organization,
    contextSources: config.contextSources,
    countTokens,
    stateStore,
  });
}
