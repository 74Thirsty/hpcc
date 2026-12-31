import { isPilotReadOnlyCapability } from './capability-catalog.ts';

export type CapabilityGrant = {
  positionId: string;
  capability: string;
  jurisdictions: string[];
};

export type AuthorizationInput = {
  positionId: string;
  capability: string;
  jurisdiction: string;
  approval: 'not-required' | 'approved' | 'required-pending';
  grants: CapabilityGrant[];
};

export type AuthorizationDecision =
  | { allowed: true; reason: 'grant-matched' }
  | {
      allowed: false;
      reason: 'live-brokerage-disabled' | 'side-effects-disabled' | 'unregistered-capability' | 'approval-pending' | 'invalid-authorization-input' | 'no-matching-grant' | 'jurisdiction-mismatch';
    };

/** Deterministic pilot gate. Live brokerage is deliberately never authorized. */
export function authorizeCapability(input: AuthorizationInput): AuthorizationDecision {
  const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
  if (
    !isNonEmptyString(input?.positionId) ||
    !isNonEmptyString(input?.capability) ||
    !isNonEmptyString(input?.jurisdiction) ||
    !['not-required', 'approved', 'required-pending'].includes(input?.approval) ||
    !Array.isArray(input?.grants) ||
    input.grants.some((grant) =>
      !isNonEmptyString(grant?.positionId) ||
      !isNonEmptyString(grant?.capability) ||
      !Array.isArray(grant?.jurisdictions) ||
      grant.jurisdictions.some((scope) => !isNonEmptyString(scope)),
    )
  ) {
    return { allowed: false, reason: 'invalid-authorization-input' };
  }
  if (input.capability.startsWith('broker.') || input.capability === 'trading.execute.live') {
    return { allowed: false, reason: 'live-brokerage-disabled' };
  }
  if (/(?:^|[._-])(write|place|submit|execute|cancel|replace|withdraw|transfer|exercise|close)(?:[._-]|$)/i.test(input.capability)) {
    return { allowed: false, reason: 'side-effects-disabled' };
  }
  if (!isPilotReadOnlyCapability(input.capability)) {
    return { allowed: false, reason: 'unregistered-capability' };
  }
  if (input.approval === 'required-pending') {
    return { allowed: false, reason: 'approval-pending' };
  }

  const positionGrants = input.grants.filter(
    (grant) => grant.positionId === input.positionId && grant.capability === input.capability,
  );
  if (positionGrants.length === 0) return { allowed: false, reason: 'no-matching-grant' };
  if (!positionGrants.some((grant) => grant.jurisdictions.includes(input.jurisdiction))) {
    return { allowed: false, reason: 'jurisdiction-mismatch' };
  }
  return { allowed: true, reason: 'grant-matched' };
}
