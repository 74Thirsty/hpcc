import type { DetectionContract } from '../surveillance.ts';
import { STRATEGY_001_SURVEILLANCE_CONTRACT } from './adaptive-moving-averages-contract.ts';
import { STRATEGY_002_SURVEILLANCE_CONTRACT } from './breakout-continuation-contract.ts';
import { STRATEGY_004_SURVEILLANCE_CONTRACT } from './elliott-wave-proxy-contract.ts';

/** Explicit detector bindings only; catalog entries without bindings are not invoked. */
export const CANONICAL_SURVEILLANCE_CONTRACTS: readonly DetectionContract[] = Object.freeze([
  STRATEGY_001_SURVEILLANCE_CONTRACT,
  STRATEGY_002_SURVEILLANCE_CONTRACT,
  STRATEGY_004_SURVEILLANCE_CONTRACT,
]);
