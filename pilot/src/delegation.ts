import { isPilotReadOnlyCapability } from './capability-catalog.ts';

export type DelegationInput = {
  fromPosition: string;
  toPosition: string;
  requestedCapability: string;
  requestedJurisdiction: string;
  sourceCapabilities: string[];
  recipientCapabilities: string[];
  sourceJurisdictions: string[];
  recipientJurisdictions: string[];
  approval: 'not-required' | 'approved' | 'required-pending';
};

export type DelegationDecision =
  | { allowed: true; reason: 'delegation-within-authority' }
  | {
      allowed: false;
      reason: 'invalid-delegation-input' | 'side-effects-disabled' | 'unregistered-capability' | 'approval-pending' | 'source-authority-denied' | 'recipient-capability-denied' | 'recipient-jurisdiction-denied';
    };

/** Delegation can narrow authority but cannot create or widen it. */
export function authorizeDelegation(input: DelegationInput): DelegationDecision {
  const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  const stringList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => nonEmpty(item));
  if (
    !nonEmpty(input?.fromPosition) ||
    !nonEmpty(input?.toPosition) ||
    input.fromPosition === input.toPosition ||
    !nonEmpty(input?.requestedCapability) ||
    !nonEmpty(input?.requestedJurisdiction) ||
    !stringList(input?.sourceCapabilities) ||
    !stringList(input?.recipientCapabilities) ||
    !stringList(input?.sourceJurisdictions) ||
    !stringList(input?.recipientJurisdictions) ||
    !['not-required', 'approved', 'required-pending'].includes(input?.approval)
  ) {
    return { allowed: false, reason: 'invalid-delegation-input' };
  }
  if (input.approval === 'required-pending') return { allowed: false, reason: 'approval-pending' };
  if (/(?:^|[._-])(write|place|submit|execute|cancel|replace|withdraw|transfer|exercise|close)(?:[._-]|$)/i.test(input.requestedCapability)) {
    return { allowed: false, reason: 'side-effects-disabled' };
  }
  if (input.requestedCapability.startsWith('broker.')) {
    return { allowed: false, reason: 'side-effects-disabled' };
  }
  if (!isPilotReadOnlyCapability(input.requestedCapability)) {
    return { allowed: false, reason: 'unregistered-capability' };
  }
  if (!input.sourceCapabilities.includes(input.requestedCapability)) {
    return { allowed: false, reason: 'source-authority-denied' };
  }
  if (!input.sourceJurisdictions.includes(input.requestedJurisdiction)) {
    return { allowed: false, reason: 'source-authority-denied' };
  }
  if (!input.recipientCapabilities.includes(input.requestedCapability)) {
    return { allowed: false, reason: 'recipient-capability-denied' };
  }
  if (!input.recipientJurisdictions.includes(input.requestedJurisdiction)) {
    return { allowed: false, reason: 'recipient-jurisdiction-denied' };
  }
  return { allowed: true, reason: 'delegation-within-authority' };
}
