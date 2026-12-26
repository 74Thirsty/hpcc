import { compileContext, type ContextAssignment, type ContextSourceDefinition, type CompiledContext, type TokenCounter } from '../context/compiler.ts';
import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import { parseRuntimeConfig } from './config.ts';

export interface HpccRuntimeOptions {
  organization: OrganizationGraph;
  contextSources: readonly ContextSourceDefinition[];
  countTokens: TokenCounter;
}

export interface HpccRuntime {
  health(): { status: 'READY'; organizationId: string; positions: number; contextSources: number };
  compileAssignment(assignment: ContextAssignment): CompiledContext;
}

/** Canonical runtime boundary for validated organization-bound context compilation. */
export function createHpccRuntime(options: HpccRuntimeOptions): HpccRuntime {
  if (!options || typeof options !== 'object') throw new Error('runtime options are required');
  const validation = validateOrganizationGraph(options.organization);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  if (!Array.isArray(options.contextSources) || typeof options.countTokens !== 'function') {
    throw new Error('runtime context sources and token counter are required');
  }
  const positions = new Map(options.organization.positions.map((position) => [position.id, position]));
  return {
    health() {
      return {
        status: 'READY',
        organizationId: options.organization.organizationId,
        positions: options.organization.positions.length,
        contextSources: options.contextSources.length,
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
  };
}

export function createHpccRuntimeFromConfig(value: unknown, countTokens: TokenCounter): HpccRuntime {
  const config = parseRuntimeConfig(value);
  return createHpccRuntime({
    organization: config.organization,
    contextSources: config.contextSources,
    countTokens,
  });
}
