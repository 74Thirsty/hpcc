import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import {
  authorizeCapability,
  resolveEffectiveAuthority,
  type ApprovalRecord,
  type AuthorizationDecision,
} from '../governance/authorization.ts';
import type { ApprovalLedger } from '../governance/approvals.ts';
import type { PolicyEvaluation, PolicyRegistry } from '../governance/policies.ts';
import type { RestrictionRegistry } from '../governance/restrictions.ts';
import type { SopDefinition, SopRegistry } from './sop.ts';
import type { AssetRegistry } from '../resources/assets.ts';
import type { BrokerIndex } from '../resources/brokers.ts';
import type { McpRegistry, McpToolDefinition } from '../resources/mcp.ts';
import type { ResourceRegistry } from '../resources/registry.ts';

export type DispatchResourceKind = 'asset' | 'broker' | 'mcp' | 'tool' | 'resource';

export interface DispatchResourceScope {
  kind: DispatchResourceKind;
  id: string;
  requireVerified?: boolean;
}

export interface DispatchRequest {
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  action: string;
  capability?: string;
  assignmentId?: string;
  input?: Record<string, unknown>;
  approvals?: readonly ApprovalRecord[];
  approvalRequired?: boolean;
  approvalScopeId?: string;
  resource?: DispatchResourceScope;
  now?: number;
}

export interface CapabilityHandlerContext {
  request: DispatchRequest;
  sop: SopDefinition;
  capability: string;
  authorization: AuthorizationDecision;
  policy?: PolicyEvaluation;
  mcpTool?: McpToolDefinition;
}

export type CapabilityHandler = (context: CapabilityHandlerContext) => Promise<unknown> | unknown;

export interface DispatchAuditEvent {
  kind: 'dispatch';
  dispatchId: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  action: string;
  capability?: string;
  sopId?: string;
  sopVersion?: string;
  decisionId?: string;
  policyId?: string;
  allowed: boolean;
  reasons: readonly string[];
  resource?: { kind: DispatchResourceKind; id: string };
  outcome: 'DENIED' | 'COMPLETED' | 'FAILED';
  resultDigest?: string;
  error?: string;
  occurredAt: number;
}

export interface CapabilityDispatchResult {
  dispatchId: string;
  allowed: boolean;
  completed: boolean;
  reasons: string[];
  capability?: string;
  sopId?: string;
  sopVersion?: string;
  authorization?: AuthorizationDecision;
  policy?: PolicyEvaluation;
  resource?: { kind: DispatchResourceKind; id: string };
  output?: unknown;
  error?: string;
}

export interface CapabilityDispatcherOptions {
  organization: OrganizationGraph;
  sops: SopRegistry;
  handlers: Readonly<Record<string, CapabilityHandler>>;
  policies?: PolicyRegistry;
  restrictions?: RestrictionRegistry;
  approvals?: ApprovalLedger;
  assets?: AssetRegistry;
  brokers?: BrokerIndex;
  mcp?: McpRegistry;
  resources?: ResourceRegistry;
  requirePolicy?: boolean;
  executionProfile?: 'isolated-test' | 'production';
  audit?: (event: DispatchAuditEvent) => void;
  clock?: () => number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function safeDigest(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value ?? null) ?? 'null';
  } catch {
    text = String(value);
  }
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Central default-deny capability dispatch. SOP resolution, approval proof,
 * policy, restrictions, resource scope and authorization all precede the handler.
 * Discovery never grants authority.
 */
export class CapabilityDispatcher {
  private readonly options: CapabilityDispatcherOptions;
  private readonly clock: () => number;
  private readonly auditEvents: DispatchAuditEvent[] = [];
  private sequence = 0;

  constructor(options: CapabilityDispatcherOptions) {
    if (!options?.organization || !options.sops || !options.handlers) {
      throw new Error('capability dispatcher requires organization, SOP registry and handlers');
    }
    if (options.executionProfile === 'production' && !options.policies) {
      throw new Error('production dispatcher requires policy registry');
    }
    if (options.executionProfile === 'production' && !options.restrictions) {
      throw new Error('production dispatcher requires restriction registry');
    }
    this.options = options;
    this.clock = options.clock ?? (() => Date.now());
  }

  listAudit(): DispatchAuditEvent[] {
    return this.auditEvents.map((event) => ({ ...event, reasons: [...event.reasons] }));
  }

  async dispatch(request: DispatchRequest): Promise<CapabilityDispatchResult> {
    if (!request || !nonEmpty(request.tenantId) || !nonEmpty(request.positionId) ||
        !nonEmpty(request.jurisdiction) || !nonEmpty(request.action)) {
      throw new Error('dispatch requires tenant, position, jurisdiction and action');
    }
    const now = request.now ?? this.clock();
    if (!Number.isFinite(now)) throw new Error('dispatch clock is invalid');
    const dispatchId = `dsp_${createHash('sha256').update(JSON.stringify([
      request.tenantId, request.positionId, request.jurisdiction, request.action, now, ++this.sequence,
    ])).digest('hex').slice(0, 24)}`;

    const sop = this.options.sops.resolve(request.action);
    if (!sop) {
      return this.deny(dispatchId, request, now, ['unknown_sop']);
    }
    const primaryCapability = sop.requiredCapabilities[0];
    if (!primaryCapability) {
      return this.deny(dispatchId, request, now, ['sop_capability_missing'], sop);
    }
    if (request.capability !== undefined && request.capability !== primaryCapability &&
        !sop.requiredCapabilities.includes(request.capability)) {
      return this.deny(dispatchId, request, now, ['capability_not_in_sop'], sop);
    }
    const capability = request.capability ?? primaryCapability;
    const reasons: string[] = [];
    const resource = request.resource ? { kind: request.resource.kind, id: request.resource.id } : undefined;
    let mcpTool: McpToolDefinition | undefined;
    let approvalRequired = request.approvalRequired === true;

    // Resource scope validation. MCP discovery is separate from authorization.
    if (request.resource) {
      if (!nonEmpty(request.resource.id)) {
        reasons.push('resource_id_required');
      } else if (request.resource.kind === 'asset') {
        if (!this.options.assets) reasons.push('asset_registry_unavailable');
        else if (!this.options.assets.get(request.resource.id)) reasons.push('asset_not_found');
      } else if (request.resource.kind === 'broker') {
        if (!this.options.brokers) reasons.push('broker_registry_unavailable');
        else {
          const broker = this.options.brokers.get(request.resource.id);
          if (!broker || broker.status === 'DISABLED') reasons.push('broker_not_found');
          else if (broker.status === 'UNVERIFIED' || !broker.apiAvailable) {
            reasons.push('broker_not_verified');
          }
        }
      } else if (request.resource.kind === 'mcp' || request.resource.kind === 'tool') {
        if (!this.options.mcp) reasons.push('mcp_registry_unavailable');
        else {
          const discovered = this.options.mcp.discover({
            positionId: request.positionId,
            capabilities: [...new Set([capability, ...sop.requiredCapabilities])],
          });
          mcpTool = discovered.find((tool) => tool.id === request.resource!.id);
          if (!mcpTool) reasons.push('mcp_tool_not_discoverable');
          else if (mcpTool.classification === 'FINANCIAL_SIDE_EFFECT') approvalRequired = true;
        }
      } else {
        if (!this.options.resources) reasons.push('resource_registry_unavailable');
        else if (!this.options.resources.get(request.resource.id, {
          positionId: request.positionId,
          jurisdiction: request.jurisdiction,
        })) reasons.push('resource_not_available_in_scope');
      }
    }

    let authority;
    try {
      authority = resolveEffectiveAuthority(this.options.organization, request.positionId);
    } catch {
      authority = null;
      reasons.push('position_unknown');
    }
    if (authority && !authority.jurisdictions.includes(request.jurisdiction)) reasons.push('jurisdiction_denied');
    if (authority) {
      for (const required of sop.requiredCapabilities) {
        if (!authority.capabilities.includes(required)) reasons.push(`required_capability_denied:${required}`);
      }
    }

    if (this.options.restrictions) {
      const restriction = this.options.restrictions.evaluate({
        organization: this.options.organization,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        capability,
        now,
      });
      if (!restriction.allowed) {
        reasons.push(...restriction.reasons);
        for (const match of restriction.matches) reasons.push(`restriction:${match.restrictionId}`);
      }
    }

    // Only an injected authoritative ledger is proof. Request payloads are untrusted claims.
    const approvalOptions = this.options.approvals ? { approvalLedger: this.options.approvals } : {};

    let policy: PolicyEvaluation | undefined;
    if (this.options.policies) {
      policy = this.options.policies.evaluate({
        organization: this.options.organization,
        tenantId: request.tenantId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        action: sop.action,
        capability,
        approvalRequired,
        ...(request.approvalScopeId === undefined ? {} : { approvalScopeId: request.approvalScopeId }),
        now,
      }, approvalOptions);
      if (!policy.allowed) reasons.push(...policy.reasons);
    } else if (this.options.requirePolicy === true) {
      reasons.push('policy_registry_unavailable');
    }

    const authorization = authorizeCapability(this.options.organization, {
      tenantId: request.tenantId,
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      capability,
      approvalRequired,
      ...(request.approvalScopeId === undefined ? {} : { approvalScopeId: request.approvalScopeId }),
      now,
    }, approvalOptions);
    if (!authorization.allowed) reasons.push(...authorization.reasons);
    const uniqueReasons = [...new Set(reasons)];
    if (uniqueReasons.length > 0) {
      const event = this.recordAudit(dispatchId, request, now, {
        allowed: false, reasons: uniqueReasons, outcome: 'DENIED', capability, sop,
        decisionId: authorization.decisionId, policy,
        ...(resource === undefined ? {} : { resource }),
      });
      void event;
      return {
        dispatchId,
        allowed: false,
        completed: false,
        reasons: uniqueReasons,
        capability,
        sopId: sop.id,
        sopVersion: sop.version,
        authorization,
        ...(policy === undefined ? {} : { policy }),
        ...(resource === undefined ? {} : { resource }),
      };
    }

    const handler = this.options.handlers[request.action];
    if (!handler) {
      const deniedReasons = ['handler_not_registered'];
      this.recordAudit(dispatchId, request, now, {
        allowed: false, reasons: deniedReasons, outcome: 'DENIED', capability, sop,
        decisionId: authorization.decisionId, policy,
        ...(resource === undefined ? {} : { resource }),
      });
      return {
        dispatchId,
        allowed: false,
        completed: false,
        reasons: deniedReasons,
        capability,
        sopId: sop.id,
        sopVersion: sop.version,
        authorization,
        ...(policy === undefined ? {} : { policy }),
        ...(resource === undefined ? {} : { resource }),
      };
    }

    try {
      const output = await handler({
        request,
        sop,
        capability,
        authorization,
        ...(policy === undefined ? {} : { policy }),
        ...(mcpTool === undefined ? {} : { mcpTool }),
      });
      this.recordAudit(dispatchId, request, now, {
        allowed: true, reasons: [], outcome: 'COMPLETED', capability, sop,
        decisionId: authorization.decisionId, policy, resultDigest: safeDigest(output),
        ...(resource === undefined ? {} : { resource }),
      });
      return {
        dispatchId,
        allowed: true,
        completed: true,
        reasons: [],
        capability,
        sopId: sop.id,
        sopVersion: sop.version,
        authorization,
        ...(policy === undefined ? {} : { policy }),
        ...(resource === undefined ? {} : { resource }),
        output,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'handler failed';
      this.recordAudit(dispatchId, request, now, {
        allowed: true, reasons: [], outcome: 'FAILED', capability, sop,
        decisionId: authorization.decisionId, policy, error: message,
        ...(resource === undefined ? {} : { resource }),
      });
      return {
        dispatchId,
        allowed: true,
        completed: false,
        reasons: [],
        capability,
        sopId: sop.id,
        sopVersion: sop.version,
        authorization,
        ...(policy === undefined ? {} : { policy }),
        ...(resource === undefined ? {} : { resource }),
        error: message,
      };
    }
  }

  async dispatchOrThrow(request: DispatchRequest): Promise<CapabilityDispatchResult> {
    const result = await this.dispatch(request);
    if (!result.allowed) throw new Error(`dispatch denied: ${result.reasons.join(',')} (${result.dispatchId})`);
    if (!result.completed) throw new Error(`dispatch failed: ${result.error ?? 'unknown'} (${result.dispatchId})`);
    return result;
  }

  private deny(
    dispatchId: string,
    request: DispatchRequest,
    now: number,
    reasons: readonly string[],
    sop?: SopDefinition,
  ): CapabilityDispatchResult {
    this.recordAudit(dispatchId, request, now, {
      allowed: false, reasons, outcome: 'DENIED',
      ...(sop === undefined ? {} : { sop }),
      capability: sop?.requiredCapabilities[0],
      ...(request.resource === undefined ? {} : { resource: { kind: request.resource.kind, id: request.resource.id } }),
    });
    return {
      dispatchId,
      allowed: false,
      completed: false,
      reasons: [...reasons],
      ...(sop === undefined ? {} : { sopId: sop.id, sopVersion: sop.version, capability: sop.requiredCapabilities[0] }),
      ...(request.resource === undefined ? {} : { resource: { kind: request.resource.kind, id: request.resource.id } }),
    };
  }

  private recordAudit(
    dispatchId: string,
    request: DispatchRequest,
    occurredAt: number,
    details: {
      allowed: boolean;
      reasons: readonly string[];
      outcome: DispatchAuditEvent['outcome'];
      capability?: string;
      sop?: SopDefinition;
      decisionId?: string;
      policy?: PolicyEvaluation;
      resultDigest?: string;
      error?: string;
      resource?: { kind: DispatchResourceKind; id: string };
    },
  ): DispatchAuditEvent {
    const event: DispatchAuditEvent = {
      kind: 'dispatch',
      dispatchId,
      tenantId: request.tenantId,
      positionId: request.positionId,
      jurisdiction: request.jurisdiction,
      action: request.action,
      allowed: details.allowed,
      reasons: [...details.reasons],
      outcome: details.outcome,
      occurredAt,
      ...(details.capability === undefined ? {} : { capability: details.capability }),
      ...(details.sop === undefined ? {} : { sopId: details.sop.id, sopVersion: details.sop.version }),
      ...(details.decisionId === undefined ? {} : { decisionId: details.decisionId }),
      ...(details.policy?.policyId === undefined ? {} : { policyId: details.policy.policyId }),
      ...(details.resultDigest === undefined ? {} : { resultDigest: details.resultDigest }),
      ...(details.error === undefined ? {} : { error: details.error }),
      ...(details.resource === undefined ? {} : { resource: details.resource }),
    };
    this.auditEvents.push(event);
    this.options.audit?.(event);
    return event;
  }
}
