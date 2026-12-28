import type { DetectionContract } from './domain-services.ts';
import type { RegisteredDomain } from './registration.ts';
import type { AsseRuntimeServices } from './domain-ports.ts';
export type { AsseRuntimeServices } from './domain-ports.ts';

/**
 * Domain-neutral strategy boundary.
 *
 * The canonical HPCC runtime does not depend on individual tenant strategy
 * implementations. A tenant domain pack supplies strategy definitions,
 * detectors and strategy-specific surveillance contracts through this port.
 */
export interface DomainStrategyDefinition {
  id: string;
  name: string;
  status: string;
  [key: string]: unknown;
}

export interface StrategyDomainPort extends RegisteredDomain {
  readonly domainId: string;
  readonly runtimeServices?: AsseRuntimeServices;
  /** Strategy-specific surveillance contracts supplied by the domain pack. */
  readonly surveillanceContracts: readonly DetectionContract[];
  listDefinitions(): readonly DomainStrategyDefinition[];
  getDefinition(strategyId: string): DomainStrategyDefinition | null;
  evaluate(strategyId: string, input: unknown): unknown;
  testedStrategyIds(): readonly string[];
}
