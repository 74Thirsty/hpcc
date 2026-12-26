export type SopStatus = 'APPROVED' | 'DRAFT' | 'SUPERSEDED' | 'REVOKED' | 'AWAITING_APPROVAL';
export type SopDefinition = {
  id: string;
  status: SopStatus;
  validFromMs: number;
  validUntilMs: number | null;
  actionClasses: string[];
  tools: string[];
  prerequisites: string[];
};
export type VerifiedSopSnapshot = { verified: boolean; revision: string; sops: SopDefinition[] };
export type SopActionRequest = {
  actorId: string;
  sopId: string;
  action: { actionClass: string; tool: string; target: string };
  nowMs: number;
};
export type SopGatePorts = {
  identity: { authenticate(actorId: string): Promise<{ authenticated: boolean; principalId: string | null }> };
  registry: { loadVerifiedSnapshot(): Promise<VerifiedSopSnapshot> };
  prerequisites: { check(input: { principalId: string; prerequisite: string; action: SopActionRequest['action'] }): Promise<boolean> };
  audit: { append(record: Readonly<Record<string, unknown>>): Promise<void> };
};
export type SopDecision = { allowed: boolean; reason: string; registryRevision: string | null };

const validStatuses = new Set<SopStatus>(['APPROVED', 'DRAFT', 'SUPERSEDED', 'REVOKED', 'AWAITING_APPROVAL']);
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * HPCC SOP gate contract, adapted from Stratagem's exact-status/scope/prerequisite
 * fail-closed pattern. It does not itself provide authenticated registry storage,
 * identity verification, or production audit durability; those are injected ports.
 */
export async function authorizeSopAction(request: SopActionRequest, ports: SopGatePorts): Promise<SopDecision> {
  let result: SopDecision;
  let principalId: string | null = null;
  let revision: string | null = null;
  try {
    if (!nonEmpty(request?.actorId) || !nonEmpty(request?.sopId) ||
      !nonEmpty(request?.action?.actionClass) || !nonEmpty(request?.action?.tool) ||
      !nonEmpty(request?.action?.target) || !Number.isFinite(request?.nowMs)) {
      result = { allowed: false, reason: 'invalid_request', registryRevision: null };
    } else {
      const identity = await ports.identity.authenticate(request.actorId);
      if (!identity.authenticated || identity.principalId !== request.actorId) {
        result = { allowed: false, reason: 'identity_unverified', registryRevision: null };
      } else {
        principalId = identity.principalId;
        const snapshot = await ports.registry.loadVerifiedSnapshot();
        revision = nonEmpty(snapshot.revision) ? snapshot.revision : null;
        if (!snapshot.verified || !revision || !Array.isArray(snapshot.sops)) {
          result = { allowed: false, reason: 'registry_unverified', registryRevision: revision };
        } else {
          const sop = snapshot.sops.find((item) => item?.id === request.sopId);
          if (!sop) result = { allowed: false, reason: 'sop_not_found', registryRevision: revision };
          else if (!validStatuses.has(sop.status)) result = { allowed: false, reason: 'invalid_sop_status', registryRevision: revision };
          else if (sop.status !== 'APPROVED') result = { allowed: false, reason: 'sop_not_approved', registryRevision: revision };
          else if (!Number.isFinite(sop.validFromMs) || request.nowMs < sop.validFromMs) {
            result = { allowed: false, reason: 'sop_not_yet_valid', registryRevision: revision };
          } else if (sop.validUntilMs !== null && (!Number.isFinite(sop.validUntilMs) || request.nowMs >= sop.validUntilMs)) {
            result = { allowed: false, reason: 'sop_expired', registryRevision: revision };
          } else if (!Array.isArray(sop.actionClasses) || !Array.isArray(sop.tools) ||
            !sop.actionClasses.includes(request.action.actionClass) || !sop.tools.includes(request.action.tool)) {
            result = { allowed: false, reason: 'scope_mismatch', registryRevision: revision };
          } else if (!Array.isArray(sop.prerequisites)) {
            result = { allowed: false, reason: 'invalid_prerequisites', registryRevision: revision };
          } else {
            let allVerified = true;
            for (const prerequisite of sop.prerequisites) {
              if (!nonEmpty(prerequisite) || !await ports.prerequisites.check({
                principalId, prerequisite, action: request.action,
              })) {
                allVerified = false;
                break;
              }
            }
            result = allVerified
              ? { allowed: true, reason: 'sop_authorized', registryRevision: revision }
              : { allowed: false, reason: 'prerequisite_unverified', registryRevision: revision };
          }
        }
      }
    }
  } catch {
    result = { allowed: false, reason: 'authorization_dependency_unavailable', registryRevision: revision };
  }
  try {
    await ports.audit.append({
      schema: 'hpcc.sop_decision.v1',
      atMs: Number.isFinite(request?.nowMs) ? request.nowMs : null,
      actorId: nonEmpty(request?.actorId) ? request.actorId : null,
      principalId,
      sopId: nonEmpty(request?.sopId) ? request.sopId : null,
      action: request?.action ?? null,
      allowed: result.allowed,
      reason: result.reason,
      registryRevision: result.registryRevision,
    });
  } catch {
    return { allowed: false, reason: 'audit_unavailable', registryRevision: result.registryRevision };
  }
  return result;
}
