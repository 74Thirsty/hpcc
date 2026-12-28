import type { DetectionContract } from '../surveillance.ts';
import { STRATEGY_001_SURVEILLANCE_CONTRACT } from './adaptive-moving-averages-contract.ts';
import { STRATEGY_002_SURVEILLANCE_CONTRACT } from './breakout-continuation-contract.ts';
import { STRATEGY_004_SURVEILLANCE_CONTRACT } from './elliott-wave-proxy-contract.ts';
import { SPECIFIC_STRATEGY_SURVEILLANCE_CONTRACTS } from './strategy-surveillance-contracts.ts';

/**
 * Every contract is strategy-specific: three hand-written source-grounded contracts
 * plus 98 contracts built from per-strategy authoritative specifications.
 * Outputs are observations and never execution authority.
 */
export const SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS: readonly DetectionContract[] = Object.freeze([
  STRATEGY_001_SURVEILLANCE_CONTRACT,
  STRATEGY_002_SURVEILLANCE_CONTRACT,
  STRATEGY_004_SURVEILLANCE_CONTRACT,
  ...SPECIFIC_STRATEGY_SURVEILLANCE_CONTRACTS,
]);

/** All canonical strategy-specific runtime bindings. Generic bindings are not accepted. */
export const CANONICAL_SURVEILLANCE_CONTRACTS: readonly DetectionContract[] = Object.freeze([
  ...SOURCE_SPECIFIC_SURVEILLANCE_CONTRACTS,
]);
