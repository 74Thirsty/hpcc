/**
 * ASSE's concrete service composition. HPCC consumes this bundle through the
 * `StrategyDomainPort` contract and does not select individual implementations.
 */
import * as services from '../../core/application/domain-services.ts';

export const ASSE_RUNTIME_SERVICES = services;
