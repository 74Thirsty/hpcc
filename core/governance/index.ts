export {
  authorizeCapability,
  authorizeOrThrow,
  resolveEffectiveAuthority,
} from './authorization.ts';
export type {
  ApprovalRecord,
  AuthorizationDecision,
  AuthorizationRequest,
  EffectiveAuthority,
  GovernanceAuditEvent,
} from './authorization.ts';
export {
  AuthoritySourceRegistry,
  effectiveAuthorityFor,
} from './authority.ts';
export type {
  AuthorityExclusion,
  AuthorityResolution,
  AuthoritySource,
  AuthoritySourceStatus,
} from './authority.ts';
export { ApprovalLedger, createApprovalLedger } from './approvals.ts';
export type { ApprovalIssueRequest, IssuedApproval } from './approvals.ts';
export {
  GovernanceConflictError,
  compareAuthorityPrecedence,
  compareGovernanceVersions,
  detectAuthorityConflicts,
  resolveAuthorityConflicts,
} from './conflicts.ts';
export type { ConflictCandidate, ConflictDetection, ConflictResolution } from './conflicts.ts';
export {
  assertJurisdictionGranted,
  authorityCovers,
  isJurisdictionGranted,
  jurisdictionMatches,
  positionScopeMatches,
  resolveJurisdictions,
} from './jurisdiction.ts';
export type { ScopedPositionMatch } from './jurisdiction.ts';
export { PolicyRegistry } from './policies.ts';
export type { GovernancePolicy, PolicyEvaluation, PolicyEvaluationRequest } from './policies.ts';
export { RestrictionRegistry, assertRestrictionsAllow } from './restrictions.ts';
export type { RestrictionDefinition, RestrictionEvaluation, RestrictionMatch } from './restrictions.ts';
