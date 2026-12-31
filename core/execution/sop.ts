import type { WorkflowDefinition } from './state.ts';

export interface SopTrigger {
  description: string;
  sources: readonly string[];
  eventKinds?: readonly string[];
}

export interface SopRequiredContext {
  description: string;
  sourceIds: readonly string[];
  mandatory: boolean;
}

export interface SopFailureHandling {
  retryLimit: number;
  onFailure: 'ESCALATE' | 'ABORT' | 'RECOVER' | 'RECONCILE';
  description: string;
}

export interface SopEscalation {
  positionId: string;
  conditions: readonly string[];
}

export interface SopRecovery {
  strategy: 'RESUME_CHECKPOINT' | 'RETRY_FROM_START' | 'REPLAN' | 'RECONCILE';
  maxAttempts: number;
  description: string;
}

export interface SopDefinition {
  id: string;
  version: string;
  action: string;
  title: string;
  purpose: string;
  trigger: SopTrigger;
  responsiblePositionId: string;
  requiredAuthority: {
    capabilities: readonly string[];
    requiresApproval: boolean;
    jurisdictionScope: readonly string[];
  };
  prerequisites: readonly string[];
  requiredContext: SopRequiredContext;
  requiredCapabilities: readonly string[];
  workflowId: string;
  executionWorkflow: readonly string[];
  validation: readonly string[];
  failureHandling: SopFailureHandling;
  escalation: SopEscalation;
  recovery: SopRecovery;
  evidence: readonly string[];
  completionCriteria: readonly string[];
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const nonEmptyArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.length > 0 && value.every(nonEmpty);

export function validateSopDefinition(sop: SopDefinition): void {
  if (!sop || typeof sop !== 'object') throw new Error('invalid SOP definition');
  if (!nonEmpty(sop.id) || !nonEmpty(sop.version) || !nonEmpty(sop.action) || !nonEmpty(sop.title) ||
      !nonEmpty(sop.purpose) || !nonEmpty(sop.responsiblePositionId) || !nonEmpty(sop.workflowId)) {
    throw new Error('SOP identity and responsibility fields are required');
  }
  if (!sop.trigger || !nonEmpty(sop.trigger.description) || !nonEmptyArray(sop.trigger.sources)) {
    throw new Error(`SOP trigger is invalid: ${sop.id}`);
  }
  if (sop.trigger.eventKinds !== undefined && !nonEmptyArray(sop.trigger.eventKinds)) {
    throw new Error(`SOP trigger event kinds are invalid: ${sop.id}`);
  }
  if (!sop.requiredAuthority || !nonEmptyArray(sop.requiredAuthority.capabilities) ||
      typeof sop.requiredAuthority.requiresApproval !== 'boolean' ||
      !nonEmptyArray(sop.requiredAuthority.jurisdictionScope)) {
    throw new Error(`SOP authority is invalid: ${sop.id}`);
  }
  if (!nonEmptyArray(sop.prerequisites)) throw new Error(`SOP prerequisites are required: ${sop.id}`);
  if (!sop.requiredContext || !nonEmpty(sop.requiredContext.description) ||
      !Array.isArray(sop.requiredContext.sourceIds) || !sop.requiredContext.sourceIds.every(nonEmpty) ||
      typeof sop.requiredContext.mandatory !== 'boolean') {
    throw new Error(`SOP required context is invalid: ${sop.id}`);
  }
  if (!nonEmptyArray(sop.requiredCapabilities)) throw new Error(`SOP required capabilities are required: ${sop.id}`);
  if (!nonEmptyArray(sop.executionWorkflow)) throw new Error(`SOP execution workflow is required: ${sop.id}`);
  if (!nonEmptyArray(sop.validation)) throw new Error(`SOP validation rules are required: ${sop.id}`);
  if (!sop.failureHandling || !Number.isSafeInteger(sop.failureHandling.retryLimit) ||
      sop.failureHandling.retryLimit < 0 ||
      !['ESCALATE', 'ABORT', 'RECOVER', 'RECONCILE'].includes(sop.failureHandling.onFailure) ||
      !nonEmpty(sop.failureHandling.description)) {
    throw new Error(`SOP failure handling is invalid: ${sop.id}`);
  }
  if (!sop.escalation || !nonEmpty(sop.escalation.positionId) || !nonEmptyArray(sop.escalation.conditions)) {
    throw new Error(`SOP escalation is invalid: ${sop.id}`);
  }
  if (!sop.recovery || !['RESUME_CHECKPOINT', 'RETRY_FROM_START', 'REPLAN', 'RECONCILE'].includes(sop.recovery.strategy) ||
      !Number.isSafeInteger(sop.recovery.maxAttempts) || sop.recovery.maxAttempts < 1 ||
      !nonEmpty(sop.recovery.description)) {
    throw new Error(`SOP recovery is invalid: ${sop.id}`);
  }
  if (!nonEmptyArray(sop.evidence)) throw new Error(`SOP evidence requirements are required: ${sop.id}`);
  if (!nonEmptyArray(sop.completionCriteria)) throw new Error(`SOP completion criteria are required: ${sop.id}`);
}

export class SopRegistry {
  private readonly byId = new Map<string, SopDefinition>();
  private readonly byAction = new Map<string, SopDefinition>();

  constructor(definitions: readonly SopDefinition[]) {
    if (!Array.isArray(definitions)) throw new Error('SOP definitions must be an array');
    for (const definition of definitions) {
      validateSopDefinition(definition);
      if (this.byId.has(definition.id) || this.byAction.has(definition.action)) {
        throw new Error(`duplicate SOP id or action: ${definition.id}`);
      }
      const copy = structuredClone(definition);
      this.byId.set(copy.id, copy);
      this.byAction.set(copy.action, copy);
    }
  }

  resolve(idOrAction: string): SopDefinition | null {
    if (!nonEmpty(idOrAction)) throw new Error('SOP id or action is required');
    const sop = this.byId.get(idOrAction) ?? this.byAction.get(idOrAction);
    return sop ? structuredClone(sop) : null;
  }

  resolveOrThrow(idOrAction: string): SopDefinition {
    const sop = this.resolve(idOrAction);
    if (!sop) throw new Error(`SOP not found: ${idOrAction}`);
    return sop;
  }

  list(): SopDefinition[] {
    return [...this.byId.values()].sort((left, right) => left.id.localeCompare(right.id)).map((sop) => structuredClone(sop));
  }
}

export function validateSopWorkflowLinks(sops: SopRegistry, workflows: readonly WorkflowDefinition[]): void {
  const byWorkflow = new Map(workflows.map((workflow) => [workflow.id, workflow]));
  const errors: string[] = [];
  for (const sop of sops.list()) {
    const workflow = byWorkflow.get(sop.workflowId);
    if (!workflow) {
      errors.push(`${sop.id} references unknown workflow ${sop.workflowId}`);
      continue;
    }
    if (workflow.sopId !== sop.id) errors.push(`${sop.id} workflow ${workflow.id} points back to ${workflow.sopId}`);
    if (!workflow.capability || !sop.requiredCapabilities.includes(workflow.capability)) {
      errors.push(`${sop.id} workflow capability ${workflow.capability} missing from SOP capabilities`);
    }
    const workflowSteps = workflow.steps.map((step) => step.id);
    if (workflowSteps.length !== sop.executionWorkflow.length ||
        workflowSteps.some((stepId, index) => sop.executionWorkflow[index] !== stepId)) {
      errors.push(`${sop.id} execution workflow does not match ${workflow.id} steps`);
    }
  }
  if (errors.length > 0) throw new Error(`SOP workflow coverage invalid: ${errors.join('; ')}`);
}

function sop(input: Omit<SopDefinition, 'version' | 'trigger' | 'responsiblePositionId' | 'requiredAuthority' | 'prerequisites' | 'requiredContext' | 'requiredCapabilities' | 'validation' | 'failureHandling' | 'escalation' | 'recovery' | 'evidence' | 'completionCriteria'> & Partial<Pick<SopDefinition, 'version' | 'responsiblePositionId' | 'requiredAuthority' | 'prerequisites' | 'requiredContext' | 'requiredCapabilities' | 'validation' | 'failureHandling' | 'escalation' | 'recovery' | 'evidence' | 'completionCriteria'>> & { trigger: SopTrigger; executionWorkflow: readonly string[] }): SopDefinition {
  const responsible = input.responsiblePositionId ?? 'trading-operations';
  const capabilities = input.requiredCapabilities ?? ['strategy:evaluate'];
  const steps = input.executionWorkflow;
  return {
    id: input.id,
    version: input.version ?? '1.0.0',
    action: input.action,
    title: input.title,
    purpose: input.purpose,
    trigger: input.trigger,
    responsiblePositionId: responsible,
    requiredAuthority: input.requiredAuthority ?? {
      capabilities,
      requiresApproval: false,
      jurisdictionScope: ['trading'],
    },
    prerequisites: input.prerequisites ?? ['runtime initialized', 'persistent state available'],
    requiredContext: input.requiredContext ?? {
      description: `Compiled context for ${input.action}`,
      sourceIds: [],
      mandatory: false,
    },
    requiredCapabilities: capabilities,
    workflowId: input.workflowId,
    executionWorkflow: steps,
    validation: input.validation ?? ['inputs_valid', 'authority_verified', 'state_fresh'],
    failureHandling: input.failureHandling ?? {
      retryLimit: 1,
      onFailure: 'ESCALATE',
      description: 'Checkpoint failure, retain evidence and escalate when retry budget is exhausted',
    },
    escalation: input.escalation ?? {
      positionId: 'owner',
      conditions: ['validation failed', 'execution outcome ambiguous'],
    },
    recovery: input.recovery ?? {
      strategy: 'RESUME_CHECKPOINT',
      maxAttempts: 3,
      description: 'Resume from the last durable checkpoint after verifying external side effects',
    },
    evidence: input.evidence ?? ['workflow checkpoint', 'step audit events', 'completion result'],
    completionCriteria: input.completionCriteria ?? ['all required steps completed', 'result persisted', 'evidence recorded'],
  };
}

/** Canonical machine-resolvable operational SOP set linked to executable workflows. */
export const CANONICAL_SOPS: readonly SopDefinition[] = [
  sop({
    id: 'SOP-CONTEXT-COMPILE', action: 'context.compile', title: 'Compile Assignment Context',
    purpose: 'Resolve authority-inherited, scope-filtered context for an assignment with token accounting.',
    trigger: { description: 'Assignment context requested', sources: ['assignment'] },
    workflowId: 'wf_context_compile',
    executionWorkflow: ['resolve_scope', 'compile_context', 'persist_manifest', 'return_context'],
    requiredCapabilities: ['context:compile'], validation: ['assignment_valid', 'mandatory_sources_approved', 'budget_respected'],
  }),
  sop({
    id: 'SOP-ASSIGNMENT-EXECUTE', action: 'assignment.execute', title: 'Execute Assignment',
    purpose: 'Run a governance-bound assignment through compiled context and authorized capability dispatch.',
    trigger: { description: 'Assignment dispatched', sources: ['assignment', 'owner-directive'] },
    workflowId: 'wf_assignment_execute',
    executionWorkflow: ['authenticate_assignment', 'compile_context', 'authorize_execution', 'run_assignment', 'record_evidence'],
    requiredCapabilities: ['context:compile', 'strategy:evaluate'],
  }),
  sop({
    id: 'SOP-ACCOUNT-DISCOVER', action: 'account.discover', title: 'Discover and Reconcile Accounts',
    purpose: 'Discover authorized broker accounts, reconcile balances and persist account state.',
    trigger: { description: 'Account discovery requested or reconnect', sources: ['broker', 'runtime'] },
    workflowId: 'wf_account_discover',
    executionWorkflow: ['authenticate_owner', 'query_accounts', 'reconcile_accounts', 'persist_account_state'],
    requiredCapabilities: ['account:read'], responsiblePositionId: 'trading-operations',
  }),
  sop({
    id: 'SOP-PORTFOLIO-EVALUATE', action: 'portfolio.evaluate', title: 'Evaluate Portfolio',
    purpose: 'Evaluate current exposure, buying power and limits before allocation.',
    trigger: { description: 'Opportunity or owner command requires portfolio state', sources: ['account', 'positions'] },
    workflowId: 'wf_portfolio_evaluate',
    executionWorkflow: ['load_positions', 'load_balances', 'compute_exposure', 'evaluate_limits'],
    requiredCapabilities: ['account:read'],
  }),
  sop({
    id: 'SOP-MARKET-SCAN', action: 'market.surveillance.scan', title: 'Market Surveillance Scan',
    purpose: 'Continuously or event-driven scan authorized instruments and qualify non-authorizing alerts.',
    trigger: { description: 'Session schedule or market event', sources: ['market-data', 'schedule'], eventKinds: ['CANDLE', 'QUOTE', 'PRICE', 'VOLUME', 'ORDER_BOOK', 'OPTIONS_CHAIN', 'REGIME'] },
    workflowId: 'wf_market_scan',
    executionWorkflow: ['resolve_scope', 'check_session', 'fetch_market_data', 'validate_freshness', 'run_detectors', 'qualify_alerts'],
    requiredCapabilities: ['strategy:evaluate'],
  }),
  sop({
    id: 'SOP-OPPORTUNITY-QUALIFY', action: 'opportunity.qualify', title: 'Qualify Opportunity',
    purpose: 'Filter alerts using Bayesian posterior, execution cost, net EV and feasibility.',
    trigger: { description: 'Surveillance alert or candidate batch', sources: ['surveillance-alert', 'strategy-performance'] },
    workflowId: 'wf_opportunity_qualify',
    executionWorkflow: ['load_posterior', 'estimate_costs', 'compute_expected_value', 'rank_candidates'],
    requiredCapabilities: ['strategy:rank'],
  }),
  sop({
    id: 'SOP-RISK-EVALUATE', action: 'risk.evaluate', title: 'Evaluate Risk and Size Position',
    purpose: 'Enforce capital preservation, buying power and position sizing before order preparation.',
    trigger: { description: 'Opportunity selected or owner command validated', sources: ['account', 'opportunity', 'owner-command'] },
    workflowId: 'wf_risk_evaluate',
    executionWorkflow: ['load_account', 'check_buying_power', 'compute_position_size', 'enforce_limits'],
    requiredCapabilities: ['risk:evaluate'], requiredAuthority: { capabilities: ['risk:evaluate'], requiresApproval: false, jurisdictionScope: ['trading'] },
  }),
  sop({
    id: 'SOP-ORDER-PREPARE', action: 'order.prepare', title: 'Prepare Order',
    purpose: 'Resolve instrument specifications, broker compatibility and construct a validated order request.',
    trigger: { description: 'Risk-approved trade intent', sources: ['risk-decision', 'asset-registry', 'broker-index'] },
    workflowId: 'wf_order_prepare',
    executionWorkflow: ['resolve_instrument', 'verify_broker_capability', 'construct_order', 'preflight_validate'],
    requiredCapabilities: ['order:prepare'],
  }),
  sop({
    id: 'SOP-ORDER-SUBMIT', action: 'order.submit', title: 'Submit Order',
    purpose: 'Authorize, deduplicate, reserve and submit an order through an approved broker boundary.',
    trigger: { description: 'Prepared and validated order', sources: ['prepared-order', 'execution-reservation'] },
    workflowId: 'wf_order_submit',
    executionWorkflow: ['reload_checkpoint', 'authorize_order', 'check_duplicate', 'reserve_execution', 'submit_order', 'transition_reservation'],
    requiredCapabilities: ['order:submit'], requiredAuthority: { capabilities: ['order:submit'], requiresApproval: false, jurisdictionScope: ['trading'] },
  }),
  sop({
    id: 'SOP-ORDER-MONITOR', action: 'order.monitor', title: 'Monitor Order',
    purpose: 'Poll open orders, manage partial fills and reconcile order state.',
    trigger: { description: 'Order submitted or broker order event', sources: ['broker', 'order-state'], eventKinds: ['ORDER', 'EXECUTION'] },
    workflowId: 'wf_order_monitor',
    executionWorkflow: ['poll_order', 'handle_partial_fill', 'update_order_state', 'reconcile_fill'],
    requiredCapabilities: ['order:monitor'],
  }),
  sop({
    id: 'SOP-ORDER-CANCEL', action: 'order.cancel', title: 'Cancel Order',
    purpose: 'Cancel or replace a working order and verify broker state reconciliation.',
    trigger: { description: 'Cancel request, timeout or risk intervention', sources: ['risk-decision', 'order-state', 'owner-command'] },
    workflowId: 'wf_order_cancel',
    executionWorkflow: ['authorize_cancel', 'submit_cancel', 'verify_cancel', 'reconcile_state'],
    requiredCapabilities: ['order:cancel'],
  }),
  sop({
    id: 'SOP-POSITION-MONITOR', action: 'position.monitor', title: 'Monitor Positions',
    purpose: 'Track open positions against stops, targets, invalidation and exposure limits.',
    trigger: { description: 'Position opened or market update', sources: ['positions', 'market-data'], eventKinds: ['PRICE', 'QUOTE', 'CANDLE', 'POSITION'] },
    workflowId: 'wf_position_monitor',
    executionWorkflow: ['load_positions', 'refresh_quotes', 'evaluate_stops_targets', 'mark_position_state'],
    requiredCapabilities: ['position:monitor'],
  }),
  sop({
    id: 'SOP-POSITION-EXIT', action: 'position.exit', title: 'Exit Position',
    purpose: 'Execute risk-authorized position exit and record the verified net outcome.',
    trigger: { description: 'Stop, target, invalidation or owner exit instruction', sources: ['position-monitor', 'owner-command'] },
    workflowId: 'wf_position_exit',
    executionWorkflow: ['authorize_exit', 'prepare_exit_order', 'submit_exit_order', 'reconcile_exit', 'record_outcome'],
    requiredCapabilities: ['position:exit'],
  }),
  sop({
    id: 'SOP-OUTCOME-RECORD', action: 'outcome.record', title: 'Record Strategy Outcome',
    purpose: 'Record verified closed-trade net outcome and feed Bayesian strategy performance.',
    trigger: { description: 'Position closed and reconciled', sources: ['reconciliation', 'fills'] },
    workflowId: 'wf_outcome_record',
    executionWorkflow: ['verify_fill', 'compute_net_outcome', 'persist_outcome', 'update_posterior'],
    requiredCapabilities: ['strategy:performance:record'],
  }),
  sop({
    id: 'SOP-RECONCILIATION', action: 'reconciliation.run', title: 'Reconcile Broker and Local State',
    purpose: 'Compare durable local orders, positions and cash against authoritative broker state.',
    trigger: { description: 'Startup, restart, periodic schedule or execution ambiguity', sources: ['broker', 'state-store', 'execution-reservations'] },
    workflowId: 'wf_reconciliation_run',
    executionWorkflow: ['load_local_state', 'fetch_broker_state', 'compare_states', 'persist_reconciliation'],
    requiredCapabilities: ['account:reconcile'],
  }),
  sop({
    id: 'SOP-WORKFLOW-RECOVER', action: 'workflow.recover', title: 'Recover Interrupted Workflow',
    purpose: 'Recover checkpoints, verify reservation state and resume deterministic execution.',
    trigger: { description: 'Process restart, crash recovery or explicit resume', sources: ['workflow-checkpoints', 'execution-reservations'] },
    workflowId: 'wf_workflow_recover',
    executionWorkflow: ['load_checkpoint', 'verify_reservation', 'resume_or_reconcile', 'record_recovery_evidence'],
    requiredCapabilities: ['workflow:recover'],
  }),
  sop({
    id: 'SOP-DIAGNOSTICS', action: 'diagnostics.collect', title: 'Collect Operational Diagnostics',
    purpose: 'Expose health, strategy maturity, workflow state and audit evidence for inspection.',
    trigger: { description: 'Operator request or periodic health check', sources: ['runtime', 'registry', 'audit'] },
    workflowId: 'wf_diagnostics_collect',
    executionWorkflow: ['collect_health', 'collect_strategy_metrics', 'collect_execution_state', 'persist_diagnostics'],
    requiredCapabilities: ['diagnostics:read'],
  }),
  sop({
    id: 'SOP-OWNER-PURCHASE', action: 'owner.command.purchase', title: 'Owner-Directed Purchase',
    purpose: 'Authenticate and execute an owner-directed purchase with immediate priority over lower-priority work.',
    trigger: { description: 'Authenticated owner purchase command', sources: ['owner-command'] },
    workflowId: 'wf_owner_purchase',
    executionWorkflow: ['authenticate_owner', 'resolve_purchase', 'preempt_lower_priority', 'resolve_sop', 'validate_account_and_instrument', 'risk_check', 'prepare_buy_order', 'submit_buy_order', 'reconcile_result', 'report_owner', 'resume_interrupted'],
    responsiblePositionId: 'owner',
    requiredAuthority: { capabilities: ['owner:command', 'order:submit'], requiresApproval: false, jurisdictionScope: ['trading'] },
    requiredCapabilities: ['owner:command', 'order:submit'],
    prerequisites: ['authenticated owner command', 'broker and persistence available', 'asset and broker verified'],
    requiredContext: { description: 'Owner command and account/instrument state', sourceIds: [], mandatory: true },
    validation: ['owner_authenticated', 'account_authorized', 'instrument_supported', 'buying_power_sufficient', 'duplicate_prevented'],
    failureHandling: { retryLimit: 1, onFailure: 'RECONCILE', description: 'Never retry submission without idempotency reconciliation' },
    recovery: { strategy: 'RECONCILE', maxAttempts: 3, description: 'Reconcile broker order state before reporting or resuming work' },
    evidence: ['owner authentication record', 'validation decisions', 'order submission and reconciliation', 'owner report'],
    completionCriteria: ['authorized order submitted', 'result reconciled', 'owner notified', 'preempted work resumed'],
  }),
  sop({
    id: 'SOP-OWNER-SALE', action: 'owner.command.sale', title: 'Owner-Directed Sale',
    purpose: 'Authenticate and execute an owner-directed sale with immediate priority over lower-priority work.',
    trigger: { description: 'Authenticated owner sale command', sources: ['owner-command'] },
    workflowId: 'wf_owner_sale',
    executionWorkflow: ['authenticate_owner', 'resolve_sale', 'preempt_lower_priority', 'resolve_sop', 'validate_account_and_instrument', 'risk_check', 'prepare_sell_order', 'submit_sell_order', 'reconcile_result', 'report_owner', 'resume_interrupted'],
    responsiblePositionId: 'owner',
    requiredAuthority: { capabilities: ['owner:command', 'order:submit'], requiresApproval: false, jurisdictionScope: ['trading'] },
    requiredCapabilities: ['owner:command', 'order:submit'],
    prerequisites: ['authenticated owner command', 'broker and persistence available', 'position or inventory available'],
    requiredContext: { description: 'Owner command and account/position state', sourceIds: [], mandatory: true },
    validation: ['owner_authenticated', 'account_authorized', 'instrument_supported', 'position_quantity_sufficient', 'duplicate_prevented'],
    failureHandling: { retryLimit: 1, onFailure: 'RECONCILE', description: 'Never retry submission without idempotency reconciliation' },
    recovery: { strategy: 'RECONCILE', maxAttempts: 3, description: 'Reconcile broker order state before reporting or resuming work' },
    evidence: ['owner authentication record', 'validation decisions', 'order submission and reconciliation', 'owner report'],
    completionCriteria: ['authorized order submitted', 'result reconciled', 'owner notified', 'preempted work resumed'],
  }),
];

export function createCanonicalSopRegistry(): SopRegistry {
  return new SopRegistry(CANONICAL_SOPS);
}

export const CANONICAL_SOP_ACTIONS: readonly string[] = CANONICAL_SOPS.map((item) => item.action);
