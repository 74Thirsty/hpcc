import { createHash } from 'node:crypto';
import type { OrganizationGraph } from '../organization/registry.ts';
import { authorizeCapability } from '../governance/authorization.ts';
import type { SopRegistry } from '../execution/sop.ts';
import type { WorkflowRegistry } from '../execution/pipelines.ts';
import type { WorkflowScheduler } from '../execution/scheduler.ts';
import type { StepHandler, WorkflowExecutor } from '../execution/executor.ts';
import type { WorkflowRun } from '../execution/state.ts';
import type { TradingConfiguration } from './trading-configuration.ts';
import { evaluateConfiguredLossLimits } from './trading-configuration.ts';

export type OwnerCommandAction = 'PURCHASE' | 'SALE';
export type OwnerOrderType = 'MARKET' | 'LIMIT';

export interface OwnerCommandRequest {
  commandId: string;
  action: OwnerCommandAction;
  accountId: string;
  instrument: string;
  quantity: number;
  orderType: OwnerOrderType;
  limitPrice?: number;
  jurisdiction: string;
  submittedAt: number;
  margin?: boolean;
  overnight?: boolean;
  extendedHours?: boolean;
  actorPositionId?: string;
  credential?: string;
}

export interface OwnerAuthenticationResult {
  authenticated: boolean;
  tenantId?: string;
  ownerPositionId?: string;
  reason?: string;
}

export interface OwnerAccountSnapshot {
  tenantId: string;
  accountId: string;
  buyingPower: number;
  positions: ReadonlyArray<{ instrument: string; quantity: number; availableQuantity?: number }>;
}

export interface OwnerRiskDecision {
  allowed: boolean;
  quantity: number;
  maxLoss: number;
  reason?: string;
  decisionId?: string;
  dailyLossPct?: number;
  proposedTradeLossPct?: number;
  aggregateLossPct?: number;
}

export interface OwnerOrderIntent {
  tenantId: string;
  accountId: string;
  commandId: string;
  idempotencyKey: string;
  instrument: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  orderType: OwnerOrderType;
  limitPrice?: number;
  margin?: boolean;
  overnight?: boolean;
  extendedHours?: boolean;
}

export interface OwnerOrderReceipt {
  orderId: string;
  status: 'SUBMITTED' | 'PARTIALLY_FILLED' | 'FILLED' | 'REJECTED' | 'CANCELLED' | 'UNKNOWN';
  filledQuantity?: number;
  averagePrice?: number;
}

export interface OwnerCommandPorts {
  authenticator: { authenticate(request: OwnerCommandRequest): Promise<OwnerAuthenticationResult> };
  getAccount(input: { tenantId: string; accountId: string }): Promise<OwnerAccountSnapshot | null>;
  validateInstrument(input: { tenantId: string; accountId: string; instrument: string; action: OwnerCommandAction }): Promise<{ allowed: boolean; reason?: string }>;
  risk(input: { tenantId: string; request: OwnerCommandRequest; account: OwnerAccountSnapshot }): Promise<OwnerRiskDecision>;
  submitOrder(intent: OwnerOrderIntent): Promise<OwnerOrderReceipt>;
  reconcileOrder(input: { tenantId: string; accountId: string; orderId: string }): Promise<OwnerOrderReceipt>;
  reportOwner(report: OwnerCommandReport): Promise<void>;
}

export interface OwnerCommandReport {
  commandId: string;
  action: OwnerCommandAction;
  status: 'EXECUTED' | 'REJECTED' | 'DENIED' | 'FAILED' | 'DUPLICATE_CONFLICT' | 'PENDING_RECOVERY';
  message: string;
  runId?: string;
  orderId?: string;
  instrument?: string;
  requestedQuantity?: number;
  approvedQuantity?: number;
  reconciledStatus?: OwnerOrderReceipt['status'];
  filledQuantity?: number;
  averagePrice?: number;
  preemptedRunIds?: string[];
  resumedRunIds?: string[];
  completedAt: number;
}

export interface OwnerCommandExecutionRef {
  executor?: WorkflowExecutor;
  scheduler?: WorkflowScheduler;
}

interface OrderContext {
  __ownerAuthentication?: { tenantId: string; ownerPositionId: string; requestDigest: string };
  __account?: OwnerAccountSnapshot;
  __risk?: OwnerRiskDecision;
  __orderIntent?: OwnerOrderIntent;
  __orderReceipt?: OwnerOrderReceipt;
  __reconciled?: OwnerOrderReceipt;
  __preemptedRunIds?: string[];
  __resumedRunIds?: string[];
  __report?: OwnerCommandReport;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function validateOwnerCommandRequest(request: OwnerCommandRequest): string | null {
  if (!request || typeof request !== 'object') return 'request_required';
  if (!nonEmpty(request.commandId)) return 'command_id_required';
  if (request.action !== 'PURCHASE' && request.action !== 'SALE') return 'unsupported_action';
  if (!nonEmpty(request.accountId)) return 'account_id_required';
  if (!nonEmpty(request.instrument)) return 'instrument_required';
  if (!Number.isFinite(request.quantity) || request.quantity <= 0) return 'positive_quantity_required';
  if (request.orderType !== 'MARKET' && request.orderType !== 'LIMIT') return 'unsupported_order_type';
  if (request.orderType === 'LIMIT' && (!Number.isFinite(request.limitPrice) || (request.limitPrice as number) <= 0)) {
    return 'limit_price_required';
  }
  if (!nonEmpty(request.jurisdiction)) return 'jurisdiction_required';
  if (!Number.isFinite(request.submittedAt)) return 'submitted_at_required';
  for (const key of ['margin', 'overnight', 'extendedHours'] as const) {
    if (request[key] !== undefined && typeof request[key] !== 'boolean') return `${key}_must_be_boolean`;
  }
  return null;
}

export function requestDigest(request: OwnerCommandRequest): string {
  return createHash('sha256').update(JSON.stringify([
    request.action, request.accountId, request.instrument, request.quantity,
    request.orderType, request.limitPrice ?? null, request.margin ?? false,
    request.overnight ?? false, request.extendedHours ?? false,
  ])).digest('hex');
}

function normalizeReceipt(value: OwnerOrderReceipt, label: string): OwnerOrderReceipt {
  const statuses: readonly OwnerOrderReceipt['status'][] = ['SUBMITTED', 'PARTIALLY_FILLED', 'FILLED', 'REJECTED', 'CANCELLED', 'UNKNOWN'];
  if (!value || typeof value !== 'object' || !nonEmpty(value.orderId) || !statuses.includes(value.status)) {
    throw new Error(`${label} returned an invalid order receipt`);
  }
  if (value.filledQuantity !== undefined && (!Number.isFinite(value.filledQuantity) || value.filledQuantity < 0)) {
    throw new Error(`${label} returned an invalid filled quantity`);
  }
  if (value.averagePrice !== undefined && (!Number.isFinite(value.averagePrice) || value.averagePrice <= 0)) {
    throw new Error(`${label} returned an invalid average price`);
  }
  return { ...value };
}

/** Builds the executable handler set bound to owner-priority SOP workflow steps. */
export function createOwnerCommandHandlers(
  ports: OwnerCommandPorts,
  reference: OwnerCommandExecutionRef,
  tenantId: string,
  sops: SopRegistry,
  clock: () => number = () => Date.now(),
  getTradingConfiguration?: () => TradingConfiguration,
  auditConfigurationDecision?: (event: { decision: string; allowed: boolean; reason: string }) => void,
): Record<string, StepHandler> {
  if (!ports || !reference || !nonEmpty(tenantId) || !sops) throw new Error('owner command ports, execution reference, tenant and SOP registry are required');
  const handlers: Record<string, StepHandler> = {};
  const register = (actionName: string, stepId: string, handler: StepHandler): void => {
    handlers[`${actionName}:${stepId}`] = handler;
  };

  for (const [actionName, action, side] of [
    ['owner.command.purchase', 'PURCHASE', 'BUY'],
    ['owner.command.sale', 'SALE', 'SELL'],
  ] as const) {
    register(actionName, 'authenticate_owner', async ({ run, step }) => {
      const auth = run.context.__ownerAuthentication as OrderContext['__ownerAuthentication'];
      if (!auth || auth.tenantId !== run.tenantId || auth.ownerPositionId !== run.positionId) {
        throw new Error('owner authentication context is missing or mismatched');
      }
      return { output: { authenticated: true, ownerPositionId: auth.ownerPositionId, step: step.id } };
    });

    register(actionName, 'resolve_purchase', async ({ run }) => resolveTransaction(run, action));
    register(actionName, 'resolve_sale', async ({ run }) => resolveTransaction(run, action));

    register(actionName, 'preempt_lower_priority', async ({ run }) => {
      if (!reference.scheduler || !reference.executor) return { output: { preemptedRunIds: [] }, context: { __preemptedRunIds: [] } };
      const executor = reference.executor;
      const preempted = await reference.scheduler.preemptBelow(
        run.priority,
        run.runId,
        async (runId) => {
          await executor.pause(run.tenantId, runId, `preempted_by_owner_command:${run.runId}`, run.runId);
        },
        run.tenantId,
      );
      const ids = preempted.map((task) => task.runId);
      return { output: { preemptedRunIds: ids }, context: { __preemptedRunIds: ids } };
    });

    register(actionName, 'resolve_sop', async ({ run, definition }) => {
      // SOP resolution is mandatory; absence fails the workflow before any side effect.
      const resolved = sops.resolve(definition.sopId);
      if (!resolved) throw new Error(`owner command SOP not found: ${definition.sopId}`);
      if (resolved.workflowId !== run.workflowId) throw new Error('owner command SOP workflow mismatch');
      return { output: { sopId: resolved.id, version: resolved.version, action: resolved.action, workflowId: resolved.workflowId } };
    });

    register(actionName, 'validate_account_and_instrument', async ({ run }) => {
      const request = requireRequest(run);
      const account = await ports.getAccount({ tenantId: run.tenantId, accountId: request.accountId });
      if (!account || account.tenantId !== run.tenantId || account.accountId !== request.accountId ||
          !Number.isFinite(account.buyingPower) || account.buyingPower < 0) {
        throw new Error('account is unavailable or unauthorized');
      }
      if (request.action === 'SALE') {
        const position = account.positions.find((item) => item.instrument === request.instrument);
        const available = position?.availableQuantity ?? position?.quantity ?? 0;
        if (!position || !Number.isFinite(available) || available < request.quantity) {
          throw new Error('insufficient position quantity for owner sale');
        }
      }
      if (request.action === 'PURCHASE' && account.buyingPower <= 0) {
        throw new Error('insufficient buying power');
      }
      const instrument = await ports.validateInstrument({
        tenantId: run.tenantId, accountId: request.accountId, instrument: request.instrument, action: request.action,
      });
      if (!instrument.allowed) throw new Error(`instrument validation denied: ${instrument.reason ?? 'not_allowed'}`);
      return {
        output: { accountId: account.accountId, buyingPower: account.buyingPower, instrument: request.instrument, validated: true },
        context: { __account: account },
      };
    });

    register(actionName, 'risk_check', async ({ run }) => {
      const request = requireRequest(run);
      const account = run.context.__account as OwnerAccountSnapshot | undefined;
      if (!account) throw new Error('account snapshot is missing');
      const decision = await ports.risk({ tenantId: run.tenantId, request, account });
      if (!decision || decision.allowed !== true || !Number.isFinite(decision.quantity) || decision.quantity <= 0) {
        throw new Error(`risk denied owner command: ${decision?.reason ?? 'not_allowed'}`);
      }
      if (decision.quantity > request.quantity) throw new Error('risk quantity exceeds owner request');
      if (!Number.isFinite(decision.maxLoss) || decision.maxLoss < 0) throw new Error('risk decision max loss is invalid');
      const config = getTradingConfiguration?.();
      if (!config) throw new Error('Owner command risk limits require centralized trading configuration');
      if (decision.dailyLossPct === undefined || decision.proposedTradeLossPct === undefined || decision.aggregateLossPct === undefined) {
        throw new Error('Owner command risk decision lacks daily, proposed-trade, and aggregate loss exposure percentages');
      }
      const lossDecision = evaluateConfiguredLossLimits(config, {
        dailyLossPct: decision.dailyLossPct,
        proposedTradeLossPct: decision.proposedTradeLossPct,
        aggregateLossPct: decision.aggregateLossPct,
      });
      auditConfigurationDecision?.({ decision: 'owner-command-loss-limits', allowed: lossDecision.allowed, reason: lossDecision.reason });
      if (!lossDecision.allowed) throw new Error(`trading configuration denied Owner command: ${lossDecision.reason}`);
      return {
        output: { allowed: true, quantity: decision.quantity, maxLoss: decision.maxLoss, decisionId: decision.decisionId ?? null },
        context: { __risk: decision },
      };
    });

    register(actionName, side === 'BUY' ? 'prepare_buy_order' : 'prepare_sell_order', async ({ run }) => {
      const request = requireRequest(run);
      const risk = run.context.__risk as OwnerRiskDecision | undefined;
      if (!risk?.allowed) throw new Error('risk approval is required before order preparation');
      const quantity = risk.quantity;
      const idempotencyKey = createHash('sha256').update(JSON.stringify([
        run.tenantId, request.accountId, request.commandId, action, request.instrument, side,
        quantity, request.orderType, request.limitPrice ?? null,
      ])).digest('hex');
      const intent: OwnerOrderIntent = {
        tenantId: run.tenantId,
        accountId: request.accountId,
        commandId: request.commandId,
        idempotencyKey,
        instrument: request.instrument,
        side,
        quantity,
        orderType: request.orderType,
        ...(request.limitPrice === undefined ? {} : { limitPrice: request.limitPrice }),
        ...(request.margin === undefined ? {} : { margin: request.margin }),
        ...(request.overnight === undefined ? {} : { overnight: request.overnight }),
        ...(request.extendedHours === undefined ? {} : { extendedHours: request.extendedHours }),
      };
      return { output: intent, context: { __orderIntent: intent } };
    });

    register(actionName, side === 'BUY' ? 'submit_buy_order' : 'submit_sell_order', async ({ run }) => {
      const intent = run.context.__orderIntent as OwnerOrderIntent | undefined;
      if (!intent || intent.tenantId !== run.tenantId || intent.side !== side) throw new Error('order intent is missing or invalid');
      const submittedAt = clock();
      const receipt = normalizeReceipt(await ports.submitOrder({ ...intent }), 'submitOrder');
      return {
        output: { ...receipt, submittedAt },
        context: { __orderReceipt: receipt },
      };
    });

    register(actionName, 'reconcile_result', async ({ run }) => {
      const receipt = run.context.__orderReceipt as OwnerOrderReceipt | undefined;
      const request = requireRequest(run);
      if (!receipt) throw new Error('order receipt is missing before reconciliation');
      const reconciled = normalizeReceipt(await ports.reconcileOrder({
        tenantId: run.tenantId, accountId: request.accountId, orderId: receipt.orderId,
      }), 'reconcileOrder');
      if (reconciled.orderId !== receipt.orderId) throw new Error('reconciliation order id mismatch');
      return { output: reconciled, context: { __reconciled: reconciled } };
    });

    register(actionName, 'report_owner', async ({ run }) => {
      const request = requireRequest(run);
      const reconciled = run.context.__reconciled as OwnerOrderReceipt | undefined;
      const intent = run.context.__orderIntent as OwnerOrderIntent | undefined;
      if (!reconciled || !intent) throw new Error('reconciled order result is missing');
      const status: OwnerCommandReport['status'] = reconciled.status === 'REJECTED'
        ? 'REJECTED'
        : reconciled.status === 'UNKNOWN'
          ? 'PENDING_RECOVERY'
          : 'EXECUTED';
      const report: OwnerCommandReport = {
        commandId: request.commandId,
        action: request.action,
        status,
        message: status === 'EXECUTED'
          ? `Owner ${request.action.toLowerCase()} submitted and reconciled (${reconciled.status})`
          : status === 'REJECTED'
            ? 'Owner order was rejected by the execution venue'
            : 'Owner order status is ambiguous and requires reconciliation',
        runId: run.runId,
        orderId: reconciled.orderId,
        instrument: request.instrument,
        requestedQuantity: request.quantity,
        approvedQuantity: intent.quantity,
        reconciledStatus: reconciled.status,
        ...(reconciled.filledQuantity === undefined ? {} : { filledQuantity: reconciled.filledQuantity }),
        ...(reconciled.averagePrice === undefined ? {} : { averagePrice: reconciled.averagePrice }),
        completedAt: clock(),
      };
      await ports.reportOwner(report);
      return { output: report, context: { __report: report } };
    });

    register(actionName, 'resume_interrupted', async ({ run }) => {
      const preempted = (run.context.__preemptedRunIds as string[] | undefined) ?? [];
      const resumed: string[] = [];
      const failures: Array<{ runId: string; reason: string }> = [];
      if (preempted.length > 0 && reference.executor) {
        for (const runId of preempted) {
          try {
            const result = await reference.executor.resume(run.tenantId, runId);
            if (result.status !== 'CANCELLED') resumed.push(runId);
          } catch (error) {
            failures.push({ runId, reason: error instanceof Error ? error.message : 'resume failed' });
          }
        }
      }
      return {
        output: { preemptedRunIds: preempted, resumedRunIds: resumed, failures },
        context: { __resumedRunIds: resumed },
      };
    });
  }
  return handlers;
}

function resolveTransaction(run: WorkflowRun, expectedAction: OwnerCommandAction) {
  const request = requireRequest(run);
  if (request.action !== expectedAction) throw new Error(`owner command action mismatch: ${request.action}`);
  return {
    output: {
      commandId: request.commandId, action: request.action, accountId: request.accountId,
      instrument: request.instrument, quantity: request.quantity, orderType: request.orderType,
      ...(request.limitPrice === undefined ? {} : { limitPrice: request.limitPrice }),
    },
  };
}

function requireRequest(run: WorkflowRun): OwnerCommandRequest {
  const request = (run.input as { request?: OwnerCommandRequest }).request;
  const error = validateOwnerCommandRequest(request as OwnerCommandRequest);
  if (error || !request) throw new Error(`owner command request invalid: ${error ?? 'missing'}`);
  return request;
}

export interface OwnerCommandServiceOptions {
  organization: OrganizationGraph;
  tenantId: string;
  executor: WorkflowExecutor;
  workflows: WorkflowRegistry;
  sops: SopRegistry;
  ports: OwnerCommandPorts;
  clock?: () => number;
}

/** Authenticated owner-command preemption and execution entry point. */
export class OwnerCommandService {
  private readonly options: OwnerCommandServiceOptions;
  private readonly sops: SopRegistry;

  constructor(options: OwnerCommandServiceOptions) {
    if (!options?.organization || !nonEmpty(options.tenantId) || !options.executor || !options.workflows || !options.sops || !options.ports) {
      throw new Error('owner command service requires organization, tenant, executor, workflows, sops and ports');
    }
    this.options = options;
    this.sops = options.sops;
  }

  async process(request: OwnerCommandRequest): Promise<OwnerCommandReport> {
    const completedAt = () => (this.options.clock ?? Date.now)();
    const invalid = validateOwnerCommandRequest(request);
    if (invalid) return { commandId: request?.commandId ?? 'invalid', action: request?.action ?? 'PURCHASE', status: 'DENIED', message: `invalid_owner_command:${invalid}`, completedAt: completedAt() };

    let authentication: OwnerAuthenticationResult;
    try {
      authentication = await this.options.ports.authenticator.authenticate(request);
    } catch (error) {
      return { commandId: request.commandId, action: request.action, status: 'DENIED', message: `authentication_error:${error instanceof Error ? error.message : 'unknown'}`, completedAt: completedAt() };
    }
    if (!authentication?.authenticated || !nonEmpty(authentication.tenantId) || !nonEmpty(authentication.ownerPositionId)) {
      return { commandId: request.commandId, action: request.action, status: 'DENIED', message: `authentication_denied:${authentication?.reason ?? 'invalid_credentials'}`, completedAt: completedAt() };
    }
    if (authentication.tenantId !== this.options.tenantId) {
      return { commandId: request.commandId, action: request.action, status: 'DENIED', message: 'authentication_tenant_mismatch', completedAt: completedAt() };
    }
    if (request.actorPositionId !== undefined && request.actorPositionId !== authentication.ownerPositionId) {
      return { commandId: request.commandId, action: request.action, status: 'DENIED', message: 'spoofed_actor_position', completedAt: completedAt() };
    }

    for (const capability of ['owner:command', 'order:submit']) {
      const decision = authorizeCapability(this.options.organization, {
        tenantId: this.options.tenantId,
        positionId: authentication.ownerPositionId,
        jurisdiction: request.jurisdiction,
        capability,
        now: completedAt(),
      });
      if (!decision.allowed) {
        return { commandId: request.commandId, action: request.action, status: 'DENIED', message: `authorization_denied:${decision.reasons.join(',')}`, completedAt: completedAt() };
      }
    }

    const actionName = request.action === 'PURCHASE' ? 'owner.command.purchase' : 'owner.command.sale';
    const sop = this.sops.resolve(actionName);
    if (!sop) return { commandId: request.commandId, action: request.action, status: 'DENIED', message: 'owner_command_sop_unavailable', completedAt: completedAt() };
    const workflow = this.options.workflows.getOrThrow(sop.workflowId);
    const digest = requestDigest(request);
    const idempotencyKey = `owner-command:${request.commandId}`;
    const existing = await this.options.executor.findByIdempotencyKey(this.options.tenantId, workflow.id, idempotencyKey);
    if (existing) {
      const auth = existing.context.__ownerAuthentication as { ownerPositionId?: string; requestDigest?: string } | undefined;
      if (existing.positionId !== authentication.ownerPositionId || auth?.requestDigest !== digest) {
        return { commandId: request.commandId, action: request.action, status: 'DUPLICATE_CONFLICT', message: 'owner command id reused with different authenticated payload', runId: existing.runId, completedAt: completedAt() };
      }
      return reportFromRun(existing, request, completedAt());
    }

    try {
      const run = await this.options.executor.start({
        workflowId: workflow.id,
        tenantId: this.options.tenantId,
        positionId: authentication.ownerPositionId,
        jurisdiction: request.jurisdiction,
        idempotencyKey,
        input: { request },
        context: {
          __ownerAuthentication: { tenantId: this.options.tenantId, ownerPositionId: authentication.ownerPositionId, requestDigest: digest },
        },
      });
      return reportFromRun(run, request, completedAt());
    } catch (error) {
      return { commandId: request.commandId, action: request.action, status: 'FAILED', message: error instanceof Error ? error.message : 'owner command failed', completedAt: completedAt() };
    }
  }
}

function reportFromRun(run: WorkflowRun, request: OwnerCommandRequest, completedAt: number): OwnerCommandReport {
  const report = (run.output.report_owner as OwnerCommandReport | undefined) ?? (run.context.__report as OwnerCommandReport | undefined);
  if (report) {
    const preempted = (run.context.__preemptedRunIds as string[] | undefined) ?? [];
    const resumed = (run.context.__resumedRunIds as string[] | undefined) ?? [];
    return {
      ...report,
      preemptedRunIds: preempted,
      resumedRunIds: resumed,
      completedAt,
    };
  }
  const status: OwnerCommandReport['status'] = run.status === 'COMPLETED'
    ? 'FAILED'
    : run.status === 'PAUSED' || run.status === 'ESCALATED'
      ? 'PENDING_RECOVERY'
      : 'FAILED';
  return {
    commandId: request.commandId,
    action: request.action,
    status,
    message: run.error ?? `owner workflow ended with status ${run.status}`,
    runId: run.runId,
    instrument: request.instrument,
    requestedQuantity: request.quantity,
    ...(run.context.__orderReceipt ? { orderId: (run.context.__orderReceipt as OwnerOrderReceipt).orderId } : {}),
    completedAt,
  };
}
