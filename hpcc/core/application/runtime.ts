import type { ContextAssignment, ContextSourceDefinition, CompiledContext, TokenCounter } from '../context/compiler.ts';
import { ContextEngine, type ContextEngineDiagnostics, type ProgressiveCompiledContext } from '../context/progressive-loader.ts';
import { verifyManifest } from '../context/manifest.ts';
import type { RichContextSource } from '../context/validation.ts';
import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import type { TradingConfiguration } from './trading-configuration.ts';
import { authorizeTradingActivity, enforceOpenPositionLimit, evaluateConfiguredLossLimits, loadTradingConfiguration, tradingConfigurationVersion, type TradingConfigurationAuditEvent } from './trading-configuration.ts';
import { parseRuntimeConfig } from './config.ts';
import type { ApplicationConfiguration } from './config.ts';
import { DailyDrawdownController } from './daily-drawdown.ts';
import type { StateRecord, StateWrite } from '../persistence/state-store.ts';
import type { AsseRuntimeServices, StrategyDomainPort } from './domain.ts';
import type { DomainRegistry } from './registration.ts';
import type { StrategyPerformanceService, PersistedStrategyOutcome } from './domain-services.ts';
import type { PosteriorResult } from './domain-services.ts';
import type { OpportunityCandidate, RankedOpportunity, MarketRegimeResult, RegimeBar } from './domain-services.ts';
import {
  type DetectionContract,
  type StrategyAlert,
  type SurveillanceEvent,
} from './domain-services.ts';
import {
  type TemporalInvalidationFilter,
  type TemporalSequenceMatch,
  type TemporalSequencePattern,
  type TemporalSequenceSnapshot,
} from './domain-services.ts';
import {
  type CadenceTaskInput,
  type SurveillanceCadencePlan,
  type SurveillanceCadencePolicy,
  type SurveillanceCycleRequest,
  type SurveillanceCycleResult,
} from './domain-services.ts';
import type { AlertQualificationInput, AlertQualificationResult } from './domain-services.ts';
import type { SurveillanceEventJournal } from './domain-services.ts';
import {
  type AlertLifecycleState,
  type AlertQueryFilter,
  type StrategyAlertRecord,
  type StrategyAlertRepository,
} from './domain-services.ts';
import type { ContractDerivedFeatureGraph } from './domain-services.ts';
import type {
  FeatureInvalidationResult,
  FeatureProvenance,
  FeatureReadResult,
} from './domain-services.ts';
import {
  type ManagedPositionRecord,
  type PositionQuoteInput,
  type PositionQuoteUpdate,
  type PositionRepository,
  type RegisterPositionInput,
} from './domain-services.ts';
import {
  type VerifiedExecutionCostRequest,
  type VerifiedExecutionCostResult,
  type VerifiedFeeSchedule,
} from './domain-services.ts';
import {
  type AccountRepository,
  type OrderExecutionAdapter,
  type OrderExecutionUpdate,
  type OrderQueryFilter,
  type OrderRecoveryResult,
  type OrderRepository,
  type ReconcileOrderResult,
  type RegisterAccountInput,
  type SubmitOrderInput,
  type SubmitOrderResult,
  type TradingAccountRecord,
  type TradingOrderRecord,
} from './domain-services.ts';
import type { VerifiedFeeScheduleRegistry } from './domain-services.ts';
import { createCanonicalWorkflowSystem, type WorkflowRegistry } from '../execution/pipelines.ts';
import type { SopDefinition, SopRegistry } from '../execution/sop.ts';
import { validateSopWorkflowLinks } from '../execution/sop.ts';
import { WorkflowScheduler } from '../execution/scheduler.ts';
import { WorkflowExecutor, type StepHandler } from '../execution/executor.ts';
import {
  InMemoryWorkflowRunRepository,
  type WorkflowAuditEvent,
  type WorkflowRun,
  type WorkflowRunRepository,
  type WorkflowStatus,
} from '../execution/state.ts';
import { authorizeCapability, resolveEffectiveAuthority, type GovernanceAuditEvent } from '../governance/authorization.ts';
import type { ApprovalLedger } from '../governance/approvals.ts';
import type { PolicyRegistry } from '../governance/policies.ts';
import type { RestrictionRegistry } from '../governance/restrictions.ts';
import type { DelegationRegistry } from '../execution/delegation.ts';
import {
  CapabilityDispatcher,
  type CapabilityDispatchResult,
  type CapabilityHandler,
  type DispatchRequest,
} from '../execution/dispatcher.ts';
import {
  WorkflowRecoveryCoordinator,
  type WorkflowRecoveryReport,
} from '../execution/recovery.ts';
import {
  createAssetRegistry,
  type AssetDefinition,
  type AssetRegistry,
} from '../resources/assets.ts';
import {
  createBrokerIndex,
  type BrokerDefinition,
  type BrokerFilter,
  type BrokerIndex,
} from '../resources/brokers.ts';
import {
  createMcpRegistry,
  type McpRegistry,
  type McpServerDefinition,
  type McpToolDefinition,
} from '../resources/mcp.ts';
import type { ResourceRegistry } from '../resources/registry.ts';
import {
  createModelRegistry,
  type ModelDefinition,
  type ModelRegistry,
} from '../resources/models.ts';
import {
  createProviderRegistry,
  type ModelProviderDefinition,
  type ProviderRegistry,
} from '../resources/providers.ts';
import {
  createModelRouter,
  type ModelRouter,
  type ModelRoutingDecision,
  type ModelRoutingRequest,
} from '../resources/routing.ts';
import {
  SelectiveInferenceCoordinator,
  type SelectiveInferenceAuditEvent,
  type SelectiveInferenceRequest,
  type SelectiveInferenceResult,
} from './selective-inference.ts';
import {
  OwnerCommandService,
  createOwnerCommandHandlers,
  type OwnerCommandExecutionRef,
  type OwnerCommandPorts,
  type OwnerCommandReport,
  type OwnerCommandRequest,
} from './owner-commands.ts';
import type { AdapterAuthorization } from '../../adapters/contracts.ts';
import type { HermesAdapter, HermesMessage, HermesTurnResult } from '../../adapters/hermes/adapter.ts';
import type { DiscordAdapter, DiscordMessage } from '../../adapters/discord/adapter.ts';
import type { McpAdapter, McpCallResult } from '../../adapters/mcp/adapter.ts';
import type { ModelInferenceResult, ProviderAdapter, ProviderMessage } from '../../adapters/providers/adapter.ts';
import type { SupabaseStateAdapter } from '../../adapters/supabase/adapter.ts';

export interface RuntimeStateStore {
  save(record: StateWrite<unknown>, expectedVersion: number | null): Promise<StateRecord<unknown>>;
}

export interface RuntimeAdapters {
  hermes?: HermesAdapter;
  discord?: DiscordAdapter;
  mcp?: McpAdapter;
  provider?: ProviderAdapter;
  supabase?: SupabaseStateAdapter;
}

export type RuntimeAdapterKind = 'hermes' | 'discord' | 'mcp' | 'provider' | 'supabase';

export interface RuntimeAdapterAuditEvent {
  kind: 'adapter';
  adapter: RuntimeAdapterKind;
  operation: string;
  tenantId: string;
  positionId: string;
  jurisdiction: string;
  capability: string;
  allowed: boolean;
  completed: boolean;
  decisionId: string;
  reasons: readonly string[];
  outcome: 'DENIED' | 'COMPLETED' | 'FAILED' | 'TIMEOUT';
  error?: string;
  occurredAt: number;
}

export interface RuntimeAdapterResult<T> {
  allowed: boolean;
  completed: boolean;
  decisionId: string;
  reasons: string[];
  result?: T;
  error?: string;
}

export interface RuntimeAgentInvocation {
  positionId: string;
  jurisdiction: string;
  assignmentId: string;
  context: ProgressiveCompiledContext;
  messages: readonly HermesMessage[];
  maxTurns?: number;
  correlationId?: string;
  timeoutMs?: number;
  now?: number;
}

export interface RuntimeModelInvocation {
  positionId: string;
  jurisdiction: string;
  providerId: string;
  modelId: string;
  messages: readonly ProviderMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  correlationId?: string;
  timeoutMs?: number;
  now?: number;
}

export interface RuntimeCommunicationRequest {
  positionId: string;
  jurisdiction: string;
  channelId: string;
  content: string;
  correlationId?: string;
  now?: number;
}

export interface RuntimeMcpInvocation {
  positionId: string;
  jurisdiction: string;
  serverId: string;
  toolName: string;
  capability: string;
  arguments: Record<string, unknown>;
  now?: number;
}

export interface HpccRuntimeOptions {
  organization: OrganizationGraph;
  tenantId?: string;
  contextSources: readonly ContextSourceDefinition[];
  countTokens: TokenCounter;
  stateStore?: RuntimeStateStore;
  adapters?: RuntimeAdapters;
  adapterAudit?: (event: RuntimeAdapterAuditEvent) => void;
  strategyPerformance?: StrategyPerformanceService;
  /** Tenant domain pack supplying strategy detectors and contracts; the core stays domain-neutral. */
  strategyDomain?: StrategyDomainPort;
  /** Explicit domain composition registry. The strategyDomain option is retained for compatibility. */
  domainRegistry?: DomainRegistry<StrategyDomainPort>;
  /** Concrete ASSE services for isolated composition/tests; production composition should register them on the domain. */
  runtimeServices?: AsseRuntimeServices;
  positionRepository?: PositionRepository;
  accounts?: AccountRepository;
  orders?: OrderRepository;
  orderExecution?: OrderExecutionAdapter;
  /** One immutable Owner-controlled configuration snapshot for all trading paths. Defaults to strict process.env parsing at execution time. */
  tradingConfiguration?: TradingConfiguration;
  /** Value-free configuration-load and authorization audit sink. */
  tradingConfigurationAudit?: (event: TradingConfigurationAuditEvent | { version: string; decision: string; allowed: boolean; reason: string }) => void;
  /** Trusted risk service snapshot in percent-of-account-equity units, required for configured loss ceilings. */
  tradingLossExposure?: (input: SubmitOrderInput) => Promise<{ dailyLossPct: number; proposedTradeLossPct: number; aggregateLossPct: number }>;
  feeSchedules?: VerifiedFeeScheduleRegistry | readonly VerifiedFeeSchedule[];
  surveillance?: { contracts: readonly DetectionContract[]; maxEvents: number };
  surveillanceJournal?: SurveillanceEventJournal;
  strategyAlerts?: StrategyAlertRepository;
  featureGraph?: ContractDerivedFeatureGraph;
  sequencePatterns?: readonly TemporalSequencePattern[];
  cadencePolicy?: Partial<SurveillanceCadencePolicy>;
  models?: ModelRegistry | readonly ModelDefinition[];
  providers?: ProviderRegistry | readonly ModelProviderDefinition[];
  modelRouter?: ModelRouter;
  selectiveInferenceAudit?: (event: SelectiveInferenceAuditEvent) => void;
  workflowRepository?: WorkflowRunRepository;
  workflowRegistry?: WorkflowRegistry;
  sopRegistry?: SopRegistry;
  workflowHandlers?: Readonly<Record<string, StepHandler>>;
  workflowScheduler?: WorkflowScheduler;
  workflowAudit?: (event: WorkflowAuditEvent | GovernanceAuditEvent) => void;
  ownerCommandPorts?: OwnerCommandPorts;
  assets?: AssetRegistry | readonly AssetDefinition[];
  brokers?: BrokerIndex | readonly BrokerDefinition[];
  mcp?: McpRegistry | { servers: readonly McpServerDefinition[]; tools: readonly McpToolDefinition[] };
  resources?: ResourceRegistry;
  policies?: PolicyRegistry;
  restrictions?: RestrictionRegistry;
  executionProfile?: 'isolated-test' | 'production';
  approvals?: ApprovalLedger;
  delegations?: DelegationRegistry;
  capabilityHandlers?: Readonly<Record<string, CapabilityHandler>>;
  recovery?: { staleAfterMs?: number; maxRecover?: number };
  /** One validated environment snapshot shared by all runtime consumers. */
  applicationConfiguration?: ApplicationConfiguration;
  dailyDrawdown?: DailyDrawdownController;
}

export interface RuntimeOpportunityInput extends Omit<OpportunityCandidate, 'posterior'> {
  marketRegime?: string;
}
export interface RuntimeOutcomeInput extends Omit<PersistedStrategyOutcome, 'tenantId'> {}
export interface RuntimeVerifiedCostRequest extends Omit<VerifiedExecutionCostRequest, 'feeSchedules' | 'brokers' | 'assets'> {}
export interface RuntimeVerifiedAlertQualificationRequest
  extends Omit<AlertQualificationInput, 'posterior' | 'cost'>,
    Omit<VerifiedExecutionCostRequest, 'feeSchedules' | 'brokers' | 'assets' | 'entry' | 'stop' | 'quantity' | 'instrument'> {}

export type ReadinessState = 'READY' | 'DEGRADED' | 'BLOCKED';
export type RuntimeDependencyState = 'READY' | 'DEGRADED' | 'BLOCKED';
export interface RuntimeHealth {
  status: ReadinessState;
  tradingReady: boolean;
  organizationId: string;
  positions: number;
  contextSources: number;
  checks: {
    initialization: RuntimeDependencyState;
    contextCompilation: RuntimeDependencyState;
    resources: RuntimeDependencyState;
    persistence: RuntimeDependencyState;
    marketData: RuntimeDependencyState;
    strategies: RuntimeDependencyState;
    brokerage: RuntimeDependencyState;
  };
  strategyCatalog: {
    total: number; cataloged: number; registeredStrategies: number;
    executableDetectors: number; surveillanceBoundDetectors: number; runtimeIntegratedDetectors: number;
    independentlyValidatedDetectors: number; endToEndValidatedDetectors: number;
    executionCapableStrategies: number; operationallyVerifiedStrategies: number;
    implemented: number; runtimeIntegrated: number; tested: number; validated: number;
    executionCapable: number; operationallyVerified: number; integrated: number;
    policyOnly: number; setupGateOnly: number; incomplete: number; notImplemented: number;
  };
}

export type OwnerInterventionKind = 'PAUSE' | 'RESUME' | 'CANCEL' | 'RECOVER';

export interface OwnerInterventionRequest {
  positionId: string;
  jurisdiction: string;
  intervention: OwnerInterventionKind;
  runId?: string;
  reason?: string;
  now?: number;
  recovery?: { staleAfterMs?: number; maxRecover?: number; now?: number };
}

export interface OwnerInterventionResult {
  allowed: boolean;
  intervention: OwnerInterventionKind;
  decisionId: string;
  reasons: string[];
  completedAt: number;
  run?: WorkflowRun;
  recovery?: WorkflowRecoveryReport;
}

export type RuntimeStrategyInput = unknown;
export type RuntimeStrategyResult = { status?: string; strategyId?: string; direction?: string; [key: string]: any };

export interface HpccRuntime {
  health(): RuntimeHealth;
  ingestSurveillanceEvent(positionId: string, jurisdiction: string, event: SurveillanceEvent): Promise<readonly StrategyAlert[]>;
  recoverSurveillance(positionId: string, jurisdiction: string): Promise<{ replayed: number; alerts: number }>;
  listActiveAlerts(positionId: string, jurisdiction: string, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]>;
  transitionAlert(positionId: string, jurisdiction: string, alertId: string, nextState: AlertLifecycleState, reason: string, options?: { now?: number; evidence?: Readonly<Record<string, unknown>> }): Promise<StrategyAlertRecord>;
  expireAlerts(positionId: string, jurisdiction: string, now: number, filter?: AlertQueryFilter): Promise<StrategyAlertRecord[]>;
  planSurveillanceCadence(positionId: string, jurisdiction: string, request: {
    now: number;
    instruments: readonly string[];
    policy?: Partial<SurveillanceCadencePolicy>;
  }): Promise<SurveillanceCadencePlan>;
  runSurveillanceCycle(positionId: string, jurisdiction: string, request: SurveillanceCycleRequest): Promise<SurveillanceCycleResult>;
  registerTemporalSequencePattern(positionId: string, jurisdiction: string, pattern: TemporalSequencePattern): void;
  invalidateTemporalSequences(positionId: string, jurisdiction: string, filter?: TemporalInvalidationFilter, reason?: string): number;
  temporalCepSnapshot(positionId: string, jurisdiction: string): Promise<TemporalSequenceSnapshot & { executionAuthorized: false }>;
  processQualifiedAlert(request: SelectiveInferenceRequest): Promise<SelectiveInferenceResult>;
  routeModel(request: ModelRoutingRequest): ModelRoutingDecision;
  selectiveInferenceAuditLog(): SelectiveInferenceAuditEvent[];
  selectiveInferenceDiagnostics(): {
    modelsConfigured: boolean;
    providersConfigured: boolean;
    routerConfigured: boolean;
    auditEvents: number;
  };
  readSurveillanceFeature(positionId: string, jurisdiction: string, scopeId: string, featureId: string, options?: { now?: number; maxAgeMs?: number }): FeatureReadResult;
  surveillanceFeatureSnapshot(positionId: string, jurisdiction: string, scopeId: string): {
    values: Record<string, unknown>;
    provenance: Record<string, FeatureProvenance>;
  };
  featureGraphDiagnostics(positionId: string, jurisdiction: string): { contracts: number; features: number; computed: number; external: number };
  invalidateSurveillanceFeature(positionId: string, jurisdiction: string, scopeId: string, featureIds: readonly string[], reason?: string): FeatureInvalidationResult;
  compileAssignment(assignment: ContextAssignment): ProgressiveCompiledContext;
  compileProgressiveAssignment(assignment: ContextAssignment): ProgressiveCompiledContext;
  contextDiagnostics(): ContextEngineDiagnostics;
  listContextSources(): RichContextSource[];
  upsertContextSource(source: RichContextSource): void;
  invalidateContextSource(id: string, reason?: string): void;
  refreshContextSource(id: string, updated?: RichContextSource): RichContextSource;
  transferContext(compiled: ProgressiveCompiledContext, destination: { positionId: string; jurisdiction: string }): ProgressiveCompiledContext;
  evaluateStrategy(positionId: string, jurisdiction: string, strategyId: string, input: RuntimeStrategyInput): RuntimeStrategyResult;
  classifyMarketRegime(positionId: string, jurisdiction: string, bars: readonly RegimeBar[], options?: { shortPeriod?: number; longPeriod?: number }): MarketRegimeResult;
  recordStrategyOutcome(positionId: string, jurisdiction: string, outcome: RuntimeOutcomeInput): Promise<{ recorded: boolean }>;
  strategyPosterior(positionId: string, jurisdiction: string, accountId: string, strategyId: string, marketRegime?: string): Promise<PosteriorResult>;
  rankOpportunities(positionId: string, jurisdiction: string, accountId: string, candidates: readonly RuntimeOpportunityInput[], limits: { maxPositions: number; maxPerInstrument: number }): Promise<{ ranked: RankedOpportunity[]; selected: RankedOpportunity[] }>;
  qualifyAlert(positionId: string, jurisdiction: string, accountId: string, input: Omit<AlertQualificationInput, 'posterior'>): Promise<AlertQualificationResult>;
  estimateVerifiedExecutionCosts(positionId: string, jurisdiction: string, request: RuntimeVerifiedCostRequest): VerifiedExecutionCostResult;
  qualifyAlertWithVerifiedCosts(positionId: string, jurisdiction: string, accountId: string, request: RuntimeVerifiedAlertQualificationRequest): Promise<AlertQualificationResult>;
  registerTradingAccount(positionId: string, jurisdiction: string, input: Omit<RegisterAccountInput, 'tenantId'>): Promise<TradingAccountRecord>;
  getTradingAccount(positionId: string, jurisdiction: string, accountId: string): Promise<TradingAccountRecord | null>;
  submitTradingOrder(positionId: string, jurisdiction: string, input: Omit<SubmitOrderInput, 'tenantId'>): Promise<SubmitOrderResult>;
  getTradingOrder(positionId: string, jurisdiction: string, orderId: string): Promise<TradingOrderRecord | null>;
  listTradingOrders(positionId: string, jurisdiction: string, filter?: OrderQueryFilter): Promise<TradingOrderRecord[]>;
  reconcileTradingOrder(positionId: string, jurisdiction: string, orderId: string, report: OrderExecutionUpdate): Promise<ReconcileOrderResult>;
  cancelTradingOrder(positionId: string, jurisdiction: string, orderId: string, options: { reason: string; now?: number }): Promise<ReconcileOrderResult>;
  recoverTradingState(positionId: string, jurisdiction: string, options: { now: number; timeoutMs: number }): Promise<OrderRecoveryResult>;
  registerPositionFromFill(positionId: string, jurisdiction: string, input: Omit<RegisterPositionInput, 'tenantId'>): Promise<ManagedPositionRecord>;
  applyPositionQuote(positionId: string, jurisdiction: string, input: Omit<PositionQuoteInput, 'tenantId'>): Promise<PositionQuoteUpdate[]>;
  compileAndPersistAssignment(assignment: ContextAssignment): Promise<{ context: ProgressiveCompiledContext; record: StateRecord<unknown> }>;
  listSops(): SopDefinition[];
  resolveSop(idOrAction: string): SopDefinition | null;
  executeWorkflow(input: {
    workflowId: string; positionId: string; jurisdiction: string; input: Record<string, unknown>;
    context?: Record<string, unknown>; idempotencyKey?: string; runId?: string; approvals?: Parameters<WorkflowExecutor['start']>[0]['approvals'];
  }): Promise<WorkflowRun>;
  resumeWorkflow(runId: string): Promise<WorkflowRun>;
  pauseWorkflow(runId: string, reason: string): Promise<WorkflowRun>;
  cancelWorkflow(runId: string, reason?: string): Promise<WorkflowRun>;
  workflowRun(runId: string): Promise<WorkflowRun | null>;
  listWorkflowRuns(filter?: { status?: WorkflowStatus }): Promise<WorkflowRun[]>;
  processOwnerCommand(request: OwnerCommandRequest): Promise<OwnerCommandReport>;
  ownerIntervene(request: OwnerInterventionRequest): Promise<OwnerInterventionResult>;
  executionDiagnostics(): {
    workflowPersistence: 'DURABLE' | 'IN_MEMORY';
    sopCount: number;
    workflowCount: number;
    scheduler: ReturnType<WorkflowScheduler['snapshot']>;
    ownerCommandsConfigured: boolean;
    auditEvents: number;
    dispatchAuditEvents: number;
    resourceRegistries: number;
  };
  adapterDiagnostics(): {
    hermes: boolean;
    discord: boolean;
    mcp: boolean;
    provider: boolean;
    supabase: boolean;
    auditEvents: number;
  };
  adapterAuditLog(): RuntimeAdapterAuditEvent[];
  invokeAgent(request: RuntimeAgentInvocation): Promise<RuntimeAdapterResult<HermesTurnResult>>;
  invokeModel(request: RuntimeModelInvocation): Promise<RuntimeAdapterResult<ModelInferenceResult>>;
  sendCommunication(request: RuntimeCommunicationRequest): Promise<RuntimeAdapterResult<DiscordMessage>>;
  invokeMcpTool(request: RuntimeMcpInvocation): Promise<RuntimeAdapterResult<McpCallResult>>;
  resourceDiagnostics(): {
    assets: number | null;
    brokers: number | null;
    executableBrokers: number | null;
    mcpServers: number | null;
    mcpTools: number | null;
    genericResources: boolean;
  };
  listAssets(filter?: { assetClass?: AssetDefinition['assetClass']; venue?: string; brokerId?: string }): AssetDefinition[];
  getAsset(id: string): AssetDefinition | null;
  listBrokers(filter?: BrokerFilter): BrokerDefinition[];
  getBroker(id: string): BrokerDefinition | null;
  listMcpServers(): McpServerDefinition[];
  listMcpTools(serverId?: string): McpToolDefinition[];
  discoverMcpTools(positionId: string, jurisdiction: string, capabilities: readonly string[]): McpToolDefinition[];
  dispatchCapability(request: DispatchRequest): Promise<CapabilityDispatchResult>;
  recoverWorkflows(options?: { now?: number }): Promise<WorkflowRecoveryReport>;
  effectiveAuthority(positionId: string): ReturnType<typeof import('../governance/authorization.ts').resolveEffectiveAuthority>;
  delegationDecision(input: { tenantId: string; fromPositionId: string; toPositionId: string; capability: string; jurisdiction: string; now?: number }): { allowed: boolean; reasons: string[]; grantId?: string };
}

/** Stable ordering for keyset replay: timestamp first, then event ID. */
function compareReplayPosition(
  left: Pick<SurveillanceEvent, 'occurredAt' | 'id'> | { occurredAt: number; eventId: string },
  right: Pick<SurveillanceEvent, 'occurredAt' | 'id'> | { occurredAt: number; eventId: string },
): number {
  const leftId = 'id' in left ? left.id : left.eventId;
  const rightId = 'id' in right ? right.id : right.eventId;
  if (left.occurredAt !== right.occurredAt) return left.occurredAt < right.occurredAt ? -1 : 1;
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

function resolveRuntimeAuthority(organization: OrganizationGraph, positionId: string) {
  return resolveEffectiveAuthority(organization, positionId);
}

function requireAsseService<T>(service: T | null, name: string): T {
  if (service === null) throw new Error(`${name} domain service is not configured`);
  return service;
}

function normalizeAssets(value: HpccRuntimeOptions['assets']): AssetRegistry | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? createAssetRegistry(value) : value as AssetRegistry;
}

function normalizeBrokers(value: HpccRuntimeOptions['brokers']): BrokerIndex | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? createBrokerIndex(value) : value as BrokerIndex;
}

function normalizeMcp(value: HpccRuntimeOptions['mcp']): McpRegistry | null {
  if (value === undefined) return null;
  if (typeof (value as McpRegistry).discover === 'function') return value as McpRegistry;
  const input = value as { servers: readonly McpServerDefinition[]; tools: readonly McpToolDefinition[] };
  return createMcpRegistry(input.servers, input.tools);
}

function normalizeModels(value: HpccRuntimeOptions['models']): ModelRegistry | null {
  if (value === undefined) return null;
  if (Array.isArray(value)) return createModelRegistry(value);
  const registry = value as ModelRegistry;
  if (typeof registry.get === 'function' && typeof registry.list === 'function') return registry;
  throw new Error('invalid model registry');
}

function normalizeProviders(value: HpccRuntimeOptions['providers']): ProviderRegistry | null {
  if (value === undefined) return null;
  if (Array.isArray(value)) return createProviderRegistry(value);
  const registry = value as ProviderRegistry;
  if (typeof registry.get === 'function' && typeof registry.list === 'function' &&
      typeof registry.isEligible === 'function') {
    return registry;
  }
  throw new Error('invalid provider registry');
}

function wrapOwnerPortsWithResources(
  ports: OwnerCommandPorts,
  assets: AssetRegistry | null,
  brokers: BrokerIndex | null,
): OwnerCommandPorts {
  if (!assets && !brokers) return ports;
  return {
    ...ports,
    async validateInstrument(input) {
      const base = await ports.validateInstrument(input);
      if (!base.allowed) return base;
      if (brokers && brokers.list({ executableOnly: true }).length === 0) {
        return { allowed: false, reason: 'no_verified_broker_available' };
      }
      if (!assets) return { allowed: true };
      const asset = assets.list().find((candidate) =>
        candidate.id === input.instrument || Object.values(candidate.identifiers).includes(input.instrument));
      if (!asset) return { allowed: false, reason: 'asset_not_registered' };
      if (brokers) {
        const compatible = brokers.list({ assetClass: asset.assetClass, executableOnly: true })
          .some((broker) => asset.brokerIds.length === 0 || asset.brokerIds.includes(broker.id));
        if (!compatible) return { allowed: false, reason: 'no_verified_broker_for_asset' };
      }
      return { allowed: true };
    },
  };
}

/** Canonical runtime boundary for validated organization-bound context compilation. */
export function createHpccRuntime(options: HpccRuntimeOptions): HpccRuntime {
  if (!options || typeof options !== 'object') throw new Error('runtime options are required');
  const validation = validateOrganizationGraph(options.organization);
  if (!validation.valid) throw new Error(`invalid organization graph: ${validation.errors.join('; ')}`);
  const tenantId = options.tenantId ?? options.organization.organizationId;
  let tradingConfigurationSnapshot: ReturnType<typeof loadTradingConfiguration> | null = null;
  const getTradingConfiguration = (): TradingConfiguration => {
    if (!tradingConfigurationSnapshot) {
      if (options.tradingConfiguration) {
        const configuration = Object.freeze({ ...options.tradingConfiguration });
        const version = tradingConfigurationVersion(configuration);
        tradingConfigurationSnapshot = Object.freeze({ version, loadedAt: Date.now(), configuration });
        options.tradingConfigurationAudit?.({ version, keys: Object.keys(configuration), loadedAt: tradingConfigurationSnapshot.loadedAt });
      } else if (options.applicationConfiguration) {
        const configuration = Object.freeze({ ...options.applicationConfiguration.trading });
        const version = tradingConfigurationVersion(configuration);
        tradingConfigurationSnapshot = Object.freeze({ version, loadedAt: Date.now(), configuration });
        options.tradingConfigurationAudit?.({ version, keys: Object.keys(configuration), loadedAt: tradingConfigurationSnapshot.loadedAt });
      } else {
        tradingConfigurationSnapshot = loadTradingConfiguration(process.env, options.tradingConfigurationAudit);
      }
    }
    return tradingConfigurationSnapshot.configuration;
  };
  if (typeof tenantId !== 'string' || tenantId.trim() === '') throw new Error('runtime tenant id is required');
  if (!Array.isArray(options.contextSources) || typeof options.countTokens !== 'function') {
    throw new Error('runtime context sources and token counter are required');
  }
  const positions = new Map(options.organization.positions.map((position) => [position.id, position]));
  const stateStore: RuntimeStateStore | undefined = options.stateStore ?? options.adapters?.supabase;
  const contextEngine = new ContextEngine({
    sources: options.contextSources,
    countTokens: options.countTokens,
    organization: options.organization,
  });
  const assetRegistry = normalizeAssets(options.assets);
  const brokerIndex = normalizeBrokers(options.brokers);
  const mcpRegistry = normalizeMcp(options.mcp);
  const modelRegistry = normalizeModels(options.models);
  const providerRegistry = normalizeProviders(options.providers);
  const modelRouter = options.modelRouter ?? (modelRegistry === null ? null : createModelRouter({
    models: modelRegistry,
    ...(providerRegistry === null ? {} : { providers: providerRegistry }),
  }));
  const resourceRegistry = options.resources ?? null;
  const configuredResourceRegistries = [assetRegistry, brokerIndex, mcpRegistry, resourceRegistry]
    .filter((registry) => registry !== null).length;
  const assetClassFor = (assetClass: AssetDefinition['assetClass']): 'equity' | 'options' | 'crypto' | 'forex' | 'futures' | null =>
    assetClass === 'equities' || assetClass === 'etfs' ? 'equity'
      : assetClass === 'cryptocurrency' ? 'crypto'
        : assetClass === 'foreign-exchange' ? 'forex'
          : assetClass === 'options' ? 'options'
            : assetClass === 'futures' ? 'futures' : null;
  let tradingSubmissionTail: Promise<void> = Promise.resolve();
  const withTradingSubmissionLock = async <T>(action: () => Promise<T>): Promise<T> => {
    const predecessor = tradingSubmissionTail;
    let release!: () => void;
    tradingSubmissionTail = new Promise<void>((resolve) => { release = resolve; });
    await predecessor;
    try { return await action(); } finally { release(); }
  };
  const baseOwnerCommandPorts = options.ownerCommandPorts
    ? wrapOwnerPortsWithResources(options.ownerCommandPorts, assetRegistry, brokerIndex)
    : undefined;
  const ownerCommandPorts: OwnerCommandPorts | undefined = baseOwnerCommandPorts ? {
    ...baseOwnerCommandPorts,
    async submitOrder(intent) {
      return withTradingSubmissionLock(async () => {
        const config = getTradingConfiguration();
        const asset = assetRegistry?.list().find((candidate) =>
          candidate.id === intent.instrument || Object.values(candidate.identifiers).includes(intent.instrument));
        const assetClass = asset ? assetClassFor(asset.assetClass) : null;
        if (!assetClass) throw new Error('Owner command instrument lacks a registered trading asset class');
        const authorization = authorizeTradingActivity(config, {
          operation: 'owner.command.order.submit', assetClass, autonomous: false,
          margin: intent.margin, overnight: intent.overnight, extendedHours: intent.extendedHours,
        });
        options.tradingConfigurationAudit?.({ version: tradingConfigurationSnapshot?.version ?? 'unknown', decision: 'owner-command-order-submit', allowed: authorization.allowed, reason: authorization.reason });
        if (!authorization.allowed) throw new Error(`trading configuration denied Owner order: ${authorization.reason}`);
        if (intent.side === 'BUY') options.dailyDrawdown?.assertRiskIncreaseAllowed();
        if (intent.side === 'BUY' && config.maxOpenPositions > 0) {
          if (!options.orders) throw new Error('finite Owner position limit requires durable order-state visibility');
          const account = await baseOwnerCommandPorts.getAccount({ tenantId: intent.tenantId, accountId: intent.accountId });
          const openPositions = account?.positions.length ?? 0;
          const pending = options.orders ? await options.orders.list(intent.tenantId, { accountId: intent.accountId, openOnly: true }) : [];
          if (!enforceOpenPositionLimit(config, openPositions + pending.length)) {
            throw new Error('trading configuration denied Owner order: MAX_OPEN_POSITIONS reached');
          }
        }
        return baseOwnerCommandPorts.submitOrder(intent);
      });
    },
  } : undefined;
  const strategyDomain = options.strategyDomain ?? options.domainRegistry?.list().find((domain) => domain.domainId === 'stratagem-trader') ?? null;
  const domainServices = options.runtimeServices ?? strategyDomain?.runtimeServices ?? null;
  const surveillanceContracts = options.surveillance?.contracts ?? strategyDomain?.surveillanceContracts ?? [];
  const surveillance = domainServices === null ? null : new domainServices.SurveillanceEngine(options.surveillance ?? {
    contracts: surveillanceContracts,
    maxEvents: 10_000,
  });
  const featureGraph = options.featureGraph ?? (domainServices === null ? null : new domainServices.ContractDerivedFeatureGraph(surveillanceContracts));
  const positionTracker = options.positionRepository && options.strategyPerformance && domainServices !== null
    ? new domainServices.PositionOutcomeTracker({ repository: options.positionRepository, performance: options.strategyPerformance })
    : null;
  const feeScheduleRegistry = options.feeSchedules === undefined
    ? null
    : domainServices === null
      ? null
      : typeof (options.feeSchedules as VerifiedFeeScheduleRegistry).get === 'function'
        && typeof (options.feeSchedules as VerifiedFeeScheduleRegistry).list === 'function'
        ? options.feeSchedules
        : new domainServices.VerifiedFeeScheduleRegistry(options.feeSchedules as readonly VerifiedFeeSchedule[]);
  const accountLedger = options.accounts && domainServices !== null ? new domainServices.AccountLedger({ repository: options.accounts }) : null;
  const orderLifecycle = options.orders && options.accounts && options.orderExecution && domainServices !== null
    ? new domainServices.OrderLifecycle({
      orders: options.orders,
      accounts: options.accounts,
      execution: options.orderExecution,
      ...(accountLedger === null ? {} : { accountLedger }),
    })
    : null;
  const resolveVerifiedCostsInternal = (request: RuntimeVerifiedCostRequest): VerifiedExecutionCostResult => {
    if (!domainServices || !feeScheduleRegistry) return { ok: false, reason: 'fee_schedule_missing' };
    if (!brokerIndex) return { ok: false, reason: 'broker_not_found' };
    if (!assetRegistry) return { ok: false, reason: 'asset_not_registered' };
    return domainServices.resolveVerifiedExecutionCosts({
      ...request,
      feeSchedules: feeScheduleRegistry,
      brokers: brokerIndex,
      assets: assetRegistry,
    });
  };
  const alertLifecycle = options.strategyAlerts && domainServices !== null
    ? new domainServices.StrategyAlertLifecycle({ repository: options.strategyAlerts })
    : null;
  const temporalCep = domainServices === null ? null : new domainServices.TemporalSequenceEngine({
    patterns: options.sequencePatterns ?? [],
    maxEvents: options.surveillance?.maxEvents ?? 10_000,
  });
  const cadenceLastEvaluated = new Map<string, number>();
  const catalog = strategyDomain?.listDefinitions() ?? [];
  const testedStrategyIds = new Set(strategyDomain?.testedStrategyIds() ?? []);
  const implemented = catalog.filter((entry) => entry.status === 'INTEGRATED').length;
  const runtimeIntegrated = implemented;
  const strategyCatalog = {
    total: catalog.length,
    cataloged: catalog.length,
    registeredStrategies: catalog.length,
    executableDetectors: implemented,
    surveillanceBoundDetectors: surveillanceContracts.length,
    runtimeIntegratedDetectors: runtimeIntegrated,
    independentlyValidatedDetectors: 0,
    endToEndValidatedDetectors: 0,
    executionCapableStrategies: 0,
    operationallyVerifiedStrategies: 0,
    implemented,
    runtimeIntegrated,
    tested: catalog.filter((entry) => testedStrategyIds.has(entry.id)).length,
    validated: 0,
    executionCapable: 0,
    operationallyVerified: 0,
    integrated: runtimeIntegrated,
    policyOnly: catalog.filter((entry) => entry.status === 'POLICY_ONLY').length,
    setupGateOnly: catalog.filter((entry) => entry.status === 'SETUP_GATE_ONLY').length,
    incomplete: catalog.filter((entry) => entry.status === 'INCOMPLETE').length,
    notImplemented: catalog.filter((entry) => entry.status === 'NOT_IMPLEMENTED').length,
  };
  const canonicalWorkflowSystem = createCanonicalWorkflowSystem();
  const sops = options.sopRegistry ?? canonicalWorkflowSystem.sops;
  const workflows = options.workflowRegistry ?? canonicalWorkflowSystem.workflows;
  validateSopWorkflowLinks(sops, workflows.list());
  const workflowRepository = options.workflowRepository ?? new InMemoryWorkflowRunRepository();
  const scheduler = options.workflowScheduler ?? new WorkflowScheduler();
  const executionReference: OwnerCommandExecutionRef = {};
  const handlers: Record<string, StepHandler> = { ...(options.workflowHandlers ?? {}) };
  if (ownerCommandPorts) {
    Object.assign(handlers, createOwnerCommandHandlers(
      ownerCommandPorts, executionReference, tenantId, sops, undefined, getTradingConfiguration,
      (event) => options.tradingConfigurationAudit?.({
        version: tradingConfigurationSnapshot?.version ?? 'unknown',
        decision: event.decision, allowed: event.allowed, reason: event.reason,
      }),
    ));
  }
  let auditEvents = 0;
  const audit = (event: WorkflowAuditEvent | GovernanceAuditEvent): void => {
    auditEvents += 1;
    options.workflowAudit?.(event);
  };
  const adapterAuditEvents: RuntimeAdapterAuditEvent[] = [];
  const recordAdapterAudit = (event: Omit<RuntimeAdapterAuditEvent, 'kind' | 'tenantId'>): void => {
    const recorded: RuntimeAdapterAuditEvent = { kind: 'adapter', tenantId, ...event, reasons: [...event.reasons] };
    adapterAuditEvents.push(recorded);
    options.adapterAudit?.(recorded);
  };
  const selectiveInferenceAuditEvents: SelectiveInferenceAuditEvent[] = [];
  const cloneSelectiveInferenceAudit = (event: SelectiveInferenceAuditEvent): SelectiveInferenceAuditEvent => ({
    ...event,
    reasons: [...event.reasons],
    includedSourceIds: [...event.includedSourceIds],
    excludedSources: event.excludedSources.map((item) => ({ ...item })),
    attempts: event.attempts.map((attempt) => ({ ...attempt, reasons: [...attempt.reasons] })),
  });
  const recordSelectiveInferenceAudit = (event: SelectiveInferenceAuditEvent): void => {
    const recorded = cloneSelectiveInferenceAudit(event);
    selectiveInferenceAuditEvents.push(recorded);
    options.selectiveInferenceAudit?.(cloneSelectiveInferenceAudit(recorded));
  };
  const authorizeRuntimeCapability = (
    positionId: string,
    jurisdiction: string,
    capability: string,
    evaluatedAt: number,
  ) => {
    const authorization = authorizeCapability(options.organization, {
      tenantId, positionId, jurisdiction, capability, approvalRequired: false, now: evaluatedAt,
    });
    audit({
      kind: 'authorization', decisionId: authorization.decisionId, tenantId, positionId, jurisdiction,
      capability, allowed: authorization.allowed, reasons: authorization.reasons, occurredAt: evaluatedAt,
    });
    return authorization;
  };
  const authorizeAdapterCall = (
    positionId: string,
    jurisdiction: string,
    capability: string,
    evaluatedAt: number,
  ) => authorizeRuntimeCapability(positionId, jurisdiction, capability, evaluatedAt);
  const adapterAuthorization = (decisionId: string, capability: string): AdapterAuthorization => ({
    decisionId, capability, allowed: true,
  });
  const invokeModelInternal = async (request: RuntimeModelInvocation): Promise<RuntimeAdapterResult<ModelInferenceResult>> => {
    const adapter = options.adapters?.provider;
    if (!adapter) throw new Error('provider adapter is not configured');
    if (!request || typeof request !== 'object') throw new Error('model invocation request is required');
    const evaluatedAt = request.now ?? Date.now();
    const capability = 'model:invoke';
    const authorization = authorizeAdapterCall(request.positionId, request.jurisdiction, capability, evaluatedAt);
    const base = {
      allowed: authorization.allowed, completed: false, decisionId: authorization.decisionId,
      reasons: [...authorization.reasons],
    };
    if (!authorization.allowed) {
      recordAdapterAudit({
        adapter: 'provider', operation: 'complete', positionId: request.positionId,
        jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
        decisionId: authorization.decisionId, reasons: authorization.reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
      });
      return base;
    }
    try {
      const result = await adapter.complete({
        authorization: adapterAuthorization(authorization.decisionId, capability),
        providerId: request.providerId,
        modelId: request.modelId,
        messages: request.messages,
        ...(request.maxOutputTokens === undefined ? {} : { maxOutputTokens: request.maxOutputTokens }),
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        ...(request.timeoutMs === undefined ? {} : { timeoutMs: request.timeoutMs }),
      });
      const completed = result.status === 'COMPLETED';
      recordAdapterAudit({
        adapter: 'provider', operation: 'complete', positionId: request.positionId,
        jurisdiction: request.jurisdiction, capability, allowed: true, completed,
        decisionId: authorization.decisionId, reasons: [], outcome: completed ? 'COMPLETED' : 'FAILED',
        ...(result.error === undefined ? {} : { error: result.error }), occurredAt: evaluatedAt,
      });
      return {
        ...base, allowed: true, completed, result,
        ...(result.error === undefined ? {} : { error: result.error }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'adapter_call_failed';
      recordAdapterAudit({
        adapter: 'provider', operation: 'complete', positionId: request.positionId,
        jurisdiction: request.jurisdiction, capability, allowed: true, completed: false,
        decisionId: authorization.decisionId, reasons: [], outcome: 'FAILED', error: message, occurredAt: evaluatedAt,
      });
      throw error;
    }
  };
  const sequenceMatchToAlert = (match: TemporalSequenceMatch): StrategyAlert => Object.freeze({
    alertId: `sequence:${match.patternId}:${match.instrument}:${match.eventIds.at(-1)}`,
    strategyId: match.strategyId,
    strategyVersion: match.strategyVersion,
    instrument: match.instrument,
    eventId: match.eventIds.at(-1)!,
    detectedAt: match.completedAt,
    state: 'TRIGGERED',
    reason: `sequence:${match.patternId}`,
    expiresAt: match.expiresAt,
    evidence: Object.freeze({
      ...match.evidence,
      matchId: match.matchId,
      source: 'temporal_cep',
      executionAuthorized: false,
    }),
    executionAuthorized: false,
  });
  const ingestSurveillanceEventInternal = async (
    event: SurveillanceEvent,
    optionsForIngest: { journal: boolean },
  ): Promise<{ alerts: StrategyAlert[]; matches: readonly TemporalSequenceMatch[] }> => {
    if (optionsForIngest.journal) await options.surveillanceJournal?.append(tenantId, event);
    const alerts: StrategyAlert[] = [...requireAsseService(surveillance, 'surveillance').ingest(event)];
    requireAsseService(featureGraph, 'feature graph').updateFromEvent(event);
    const matches = requireAsseService(temporalCep, 'temporal CEP').ingest(event);
    for (const match of matches) alerts.push(sequenceMatchToAlert(match));
    if (alertLifecycle) {
      for (const alert of alerts) await alertLifecycle.record(tenantId, alert);
    }
    return { alerts, matches };
  };
  const planSurveillanceCadenceInternal = async (
    now: number,
    instruments: readonly string[],
    policy?: Partial<SurveillanceCadencePolicy>,
  ): Promise<SurveillanceCadencePlan> => {
    if (!Array.isArray(instruments) || !instruments.every((instrument) => typeof instrument === 'string' && instrument.trim().length > 0)) {
      throw new Error('cadence instruments must be non-empty strings');
    }
    if (typeof now !== 'number' || !Number.isFinite(now)) throw new Error('cadence timestamp is invalid');
    const asseServices = requireAsseService(domainServices, 'surveillance cadence');
    const planner = new asseServices.SurveillanceCadencePlanner({
      ...(options.cadencePolicy ?? {}),
      ...(policy ?? {}),
    });
    const openPositions = options.positionRepository
      ? await options.positionRepository.listOpen(tenantId)
      : [];
    const protectiveInstruments = [...new Set(openPositions.map((position) => position.instrument))];
    const uniqueInstruments = [...new Set(instruments)];
    const tasks: CadenceTaskInput[] = [];
    for (const instrument of uniqueInstruments) {
      for (const contract of surveillanceContracts) {
        const key = `${contract.strategyId}\0${instrument}`;
        const lastEvaluatedAt = cadenceLastEvaluated.get(key);
        tasks.push({
          strategyId: contract.strategyId,
          instrument,
          state: requireAsseService(surveillance, 'surveillance').stateFor(contract.strategyId, instrument),
          eventKinds: contract.eventKinds,
          ...(contract.maximumLatencyMs === undefined ? {} : { maximumLatencyMs: contract.maximumLatencyMs }),
          ...(lastEvaluatedAt === undefined ? {} : { lastEvaluatedAt }),
        });
      }
    }
    return planner.plan({ now, tasks, protectiveInstruments });
  };
  const workflowExecutor = new WorkflowExecutor({
    organization: options.organization,
    repository: workflowRepository,
    workflows,
    handlers,
    scheduler,
    sops,
    ...(options.approvals === undefined ? {} : { approvalLedger: options.approvals }),
    audit,
  });
  executionReference.executor = workflowExecutor;
  executionReference.scheduler = scheduler;
  const ownerCommandService = ownerCommandPorts
    ? new OwnerCommandService({
      organization: options.organization,
      tenantId,
      executor: workflowExecutor,
      workflows,
      sops,
      ports: ownerCommandPorts,
    })
    : null;
  const capabilityDispatcher = new CapabilityDispatcher({
    organization: options.organization,
    sops,
    handlers: options.capabilityHandlers ?? {},
    ...(options.policies === undefined ? {} : { policies: options.policies }),
    ...(options.restrictions === undefined ? {} : { restrictions: options.restrictions }),
    ...(options.approvals === undefined ? {} : { approvals: options.approvals }),
    ...(assetRegistry === null ? {} : { assets: assetRegistry }),
    ...(brokerIndex === null ? {} : { brokers: brokerIndex }),
    ...(mcpRegistry === null ? {} : { mcp: mcpRegistry }),
    ...(resourceRegistry === null ? {} : { resources: resourceRegistry }),
    requirePolicy: options.policies !== undefined,
    executionProfile: options.executionProfile ?? 'isolated-test',
  });
  const recoveryCoordinator = new WorkflowRecoveryCoordinator({
    executor: workflowExecutor,
    repository: workflowRepository,
    sops,
    ...(options.recovery?.staleAfterMs === undefined ? {} : { staleAfterMs: options.recovery.staleAfterMs }),
    ...(options.recovery?.maxRecover === undefined ? {} : { maxRecover: options.recovery.maxRecover }),
  });
  return {
    health() {
      const checks: RuntimeHealth['checks'] = {
        initialization: 'READY',
        contextCompilation: contextEngine.listSources().length > 0 ? 'READY' : 'BLOCKED',
        resources: configuredResourceRegistries > 0 ? 'READY' : 'BLOCKED',
        persistence: stateStore ? 'READY' : 'BLOCKED',
        marketData: 'BLOCKED',
        strategies: strategyCatalog.integrated > 0 ? 'DEGRADED' : 'BLOCKED',
        brokerage: 'BLOCKED',
      };
      const tradingReady = checks.initialization === 'READY'
        && checks.contextCompilation === 'READY'
        && checks.persistence === 'READY'
        && checks.marketData === 'READY'
        && checks.strategies === 'READY'
        && checks.brokerage === 'READY';
      const status: ReadinessState = tradingReady
        ? 'READY'
        : checks.initialization === 'BLOCKED' || checks.contextCompilation === 'BLOCKED'
          ? 'BLOCKED'
          : 'DEGRADED';
      return {
        status,
        tradingReady,
        organizationId: options.organization.organizationId,
        positions: options.organization.positions.length,
        contextSources: options.contextSources.length,
        checks,
        strategyCatalog,
      };
    },
    async ingestSurveillanceEvent(positionId, jurisdiction, event) {
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) throw new Error(`surveillance jurisdiction is not granted to position ${position.id}`);
      if (!position.capabilities.includes('strategy:evaluate')) throw new Error(`position ${position.id} lacks strategy:evaluate capability`);
      const result = await ingestSurveillanceEventInternal(event, { journal: true });
      return result.alerts;
    },
    async recoverSurveillance(positionId, jurisdiction) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:evaluate')) {
        throw new Error('position lacks authorized surveillance recovery scope');
      }
      if (!options.surveillanceJournal) throw new Error('durable surveillance journal is not configured');
      let replayed = 0;
      let alerts = 0;
      let cursor: import('../trading/surveillance-journal.ts').ReplayCursor | undefined;
      while (true) {
        const page = await options.surveillanceJournal.replayPage(tenantId, cursor, 500);
        if (!Array.isArray(page.events) || page.events.length > 500) {
          throw new Error('surveillance replay page exceeds the requested bound');
        }
        let previousEvent: SurveillanceEvent | undefined;
        for (const event of page.events) {
          if (!event || typeof event.id !== 'string' || event.id.trim().length === 0 || !Number.isSafeInteger(event.occurredAt)) {
            throw new Error('surveillance replay page contains an invalid event');
          }
          if (previousEvent && compareReplayPosition(previousEvent, event) >= 0) {
            throw new Error('surveillance replay page is not strictly ordered');
          }
          if (cursor && compareReplayPosition(cursor, event) >= 0) {
            throw new Error('surveillance replay event does not advance beyond cursor');
          }
          previousEvent = event;
        }
        if (page.nextCursor) {
          if (!Number.isSafeInteger(page.nextCursor.occurredAt) || typeof page.nextCursor.eventId !== 'string' || page.nextCursor.eventId.trim().length === 0) {
            throw new Error('surveillance replay returned an invalid cursor');
          }
          const lastEvent = page.events.at(-1);
          if (!lastEvent || compareReplayPosition(lastEvent, page.nextCursor) !== 0) {
            throw new Error('surveillance replay cursor does not match the last event in its page');
          }
          if (cursor && compareReplayPosition(cursor, page.nextCursor) >= 0) {
            throw new Error('surveillance replay cursor did not advance');
          }
        }
        for (const event of page.events) {
          const emitted = await ingestSurveillanceEventInternal(event, { journal: false });
          alerts += emitted.alerts.length;
        }
        replayed += page.events.length;
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return { replayed, alerts };
    },
    async listActiveAlerts(positionId, jurisdiction, filter) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      if (!alertLifecycle) throw new Error('strategy alert lifecycle is not configured');
      return alertLifecycle.listActive(tenantId, filter);
    },
    async transitionAlert(positionId, jurisdiction, alertId, nextState, reason, transitionOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:manage')) {
        throw new Error('position lacks authorized strategy surveillance management scope');
      }
      if (!alertLifecycle) throw new Error('strategy alert lifecycle is not configured');
      return alertLifecycle.transition(tenantId, alertId, nextState, reason, transitionOptions);
    },
    async expireAlerts(positionId, jurisdiction, now, filter) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:manage')) {
        throw new Error('position lacks authorized strategy surveillance management scope');
      }
      if (!alertLifecycle) throw new Error('strategy alert lifecycle is not configured');
      return alertLifecycle.expire(tenantId, now, filter);
    },
    async planSurveillanceCadence(positionId, jurisdiction, request) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      if (!request || typeof request !== 'object') throw new Error('surveillance cadence request is required');
      return planSurveillanceCadenceInternal(request.now, request.instruments, request.policy);
    },
    async runSurveillanceCycle(positionId, jurisdiction, request) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:evaluate')) {
        throw new Error('position lacks authorized strategy:evaluate cycle scope');
      }
      if (!request || typeof request !== 'object') throw new Error('surveillance cycle request is required');
      if (typeof request.acquire !== 'function') throw new Error('surveillance acquisition function is required');
      const maxTasks = request.maxTasks ?? 100;
      if (!Number.isSafeInteger(maxTasks) || maxTasks < 1) {
        throw new Error('surveillance cycle maxTasks must be a positive safe integer');
      }
      const plan = await planSurveillanceCadenceInternal(request.now, request.instruments, request.policy);
      const selected = plan.due.slice(0, maxTasks);
      const alerts: StrategyAlert[] = [];
      const tasks: SurveillanceCycleResult['tasks'][number][] = [];
      const errors: { strategyId: string; instrument: string; error: string }[] = [];
      let acquiredEvents = 0;
      for (const task of selected) {
        const key = `${task.strategyId}\0${task.instrument}`;
        let acquired: readonly SurveillanceEvent[];
        try {
          const raw = await request.acquire({
            strategyId: task.strategyId,
            instrument: task.instrument,
            eventKinds: [...task.eventKinds],
            dueAt: task.nextDueAt,
            now: request.now,
            ...(task.maximumLatencyMs === undefined ? {} : { maximumLatencyMs: task.maximumLatencyMs }),
          });
          if (!Array.isArray(raw)) throw new Error('surveillance acquisition must return an array of events');
          for (const event of raw) {
            requireAsseService(domainServices, 'surveillance').validateSurveillanceEvent(event);
            if (!task.eventKinds.includes(event.kind)) {
              throw new Error(`acquired event kind is not subscribed: ${event.kind}`);
            }
          }
          acquired = raw;
        } catch (error) {
          const message = error instanceof Error ? error.message : 'surveillance_acquisition_failed';
          errors.push({ strategyId: task.strategyId, instrument: task.instrument, error: message });
          tasks.push({
            strategyId: task.strategyId, instrument: task.instrument,
            status: 'FAILED', events: 0, alerts: 0, error: message,
          });
          continue;
        }
        const taskAlerts: StrategyAlert[] = [];
        let processed = 0;
        try {
          for (const event of acquired) {
            const result = await ingestSurveillanceEventInternal(event, { journal: true });
            taskAlerts.push(...result.alerts);
            processed += 1;
          }
          cadenceLastEvaluated.set(key, request.now);
          alerts.push(...taskAlerts);
          acquiredEvents += processed;
          tasks.push({
            strategyId: task.strategyId,
            instrument: task.instrument,
            status: 'ACQUIRED',
            events: processed,
            alerts: taskAlerts.length,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'surveillance_ingest_failed';
          alerts.push(...taskAlerts);
          acquiredEvents += processed;
          errors.push({ strategyId: task.strategyId, instrument: task.instrument, error: message });
          tasks.push({
            strategyId: task.strategyId, instrument: task.instrument,
            status: 'FAILED', events: processed, alerts: taskAlerts.length, error: message,
          });
        }
      }
      return {
        now: request.now,
        planned: plan.metrics.totalTasks,
        due: plan.due.length,
        attempted: selected.length,
        acquiredEvents,
        alerts,
        tasks,
        errors,
        truncated: plan.due.length - selected.length,
        executionAuthorized: false,
      };
    },
    registerTemporalSequencePattern(positionId, jurisdiction, pattern) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:manage')) {
        throw new Error('position lacks authorized strategy surveillance management scope');
      }
      requireAsseService(temporalCep, 'temporal CEP').registerPattern(pattern);
    },
    invalidateTemporalSequences(positionId, jurisdiction, filter, reason) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:manage')) {
        throw new Error('position lacks authorized strategy surveillance management scope');
      }
      return requireAsseService(temporalCep, 'temporal CEP').invalidate(filter, reason);
    },
    async temporalCepSnapshot(positionId, jurisdiction) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      return { ...requireAsseService(temporalCep, 'temporal CEP').snapshot(), executionAuthorized: false as const };
    },
    async processQualifiedAlert(request) {
      if (!request || typeof request !== 'object') throw new Error('selective inference request is required');
      const position = positions.get(request.positionId);
      if (!position) throw new Error(`unknown position id: ${request.positionId}`);
      const authority = resolveRuntimeAuthority(options.organization, request.positionId);
      if (!authority.jurisdictions.includes(request.jurisdiction)) {
        throw new Error(`selective inference jurisdiction is not granted to position ${position.id}`);
      }
      const coordinator = new SelectiveInferenceCoordinator({
        tenantId,
        authorize: (capability, evaluatedAt) =>
          authorizeRuntimeCapability(request.positionId, request.jurisdiction, capability, evaluatedAt),
        ...(alertLifecycle === null ? {} : {
          getAlert: (alertId: string) => alertLifecycle.get(tenantId, alertId),
        }),
        compileContext: (assignment) => contextEngine.compile(assignment),
        ...(modelRouter === null ? {} : {
          routeModel: (routingRequest: ModelRoutingRequest) => modelRouter.route(routingRequest),
        }),
        hasProviderRegistry: providerRegistry !== null,
        invokeModel: (invocation) => invokeModelInternal(invocation as RuntimeModelInvocation),
        audit: recordSelectiveInferenceAudit,
      });
      return coordinator.process(request);
    },
    routeModel(request) {
      if (!modelRouter) throw new Error('model router is not configured');
      if (!request || typeof request !== 'object') throw new Error('model routing request is required');
      const position = positions.get(request.positionId);
      if (!position) throw new Error(`unknown position id: ${request.positionId}`);
      const authority = resolveRuntimeAuthority(options.organization, request.positionId);
      if (!authority.jurisdictions.includes(request.jurisdiction)) {
        throw new Error(`routing jurisdiction is not granted to position ${position.id}`);
      }
      return modelRouter.route(request);
    },
    selectiveInferenceAuditLog() {
      return selectiveInferenceAuditEvents.map(cloneSelectiveInferenceAudit);
    },
    selectiveInferenceDiagnostics() {
      return {
        modelsConfigured: modelRegistry !== null,
        providersConfigured: providerRegistry !== null,
        routerConfigured: modelRouter !== null,
        auditEvents: selectiveInferenceAuditEvents.length,
      };
    },
    readSurveillanceFeature(positionId, jurisdiction, scopeId, featureId, readOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      return requireAsseService(featureGraph, 'feature graph').read(scopeId, featureId, readOptions);
    },
    surveillanceFeatureSnapshot(positionId, jurisdiction, scopeId) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      const snapshot = requireAsseService(featureGraph, 'feature graph').snapshot(scopeId);
      return {
        values: Object.fromEntries(snapshot.values),
        provenance: Object.fromEntries(snapshot.provenance),
      };
    },
    featureGraphDiagnostics(positionId, jurisdiction) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:read')) {
        throw new Error('position lacks authorized strategy surveillance read scope');
      }
      return requireAsseService(featureGraph, 'feature graph').describe();
    },
    invalidateSurveillanceFeature(positionId, jurisdiction, scopeId, featureIds, reason) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:surveillance:manage')) {
        throw new Error('position lacks authorized strategy surveillance management scope');
      }
      return requireAsseService(featureGraph, 'feature graph').invalidate(scopeId, featureIds, reason);
    },
    compileAssignment(assignment) {
      const position = positions.get(assignment?.positionId);
      if (!position) throw new Error(`unknown position id: ${assignment?.positionId ?? ''}`);
      if (!position.jurisdiction.includes(assignment.jurisdiction)) {
        throw new Error(`assignment jurisdiction is not granted to position ${position.id}`);
      }
      return contextEngine.compile(assignment);
    },
    compileProgressiveAssignment(assignment) {
      return contextEngine.compile(assignment);
    },
    contextDiagnostics() {
      return contextEngine.diagnostics();
    },
    listContextSources() {
      return contextEngine.listSources();
    },
    upsertContextSource(source) {
      contextEngine.upsertSource(source);
    },
    invalidateContextSource(id, reason) {
      contextEngine.invalidateSource(id, reason);
    },
    refreshContextSource(id, updated) {
      return contextEngine.refreshSource(id, updated);
    },
    transferContext(compiled, destination) {
      return contextEngine.transfer(compiled, destination);
    },
    evaluateStrategy(positionId, jurisdiction, strategyId, input) {
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) {
        throw new Error(`strategy evaluation jurisdiction is not granted to position ${position.id}`);
      }
      if (!position.capabilities.includes('strategy:evaluate')) {
        throw new Error(`position ${position.id} lacks strategy:evaluate capability`);
      }
      const definition = strategyDomain?.getDefinition(strategyId) ?? null;
      if (!definition) throw new Error(`unknown strategy: ${strategyId}`);
      if (definition.status === 'NOT_IMPLEMENTED') throw new Error(`strategy is not implemented: ${strategyId}`);
      if (!strategyDomain) throw new Error('strategy domain is not configured');
      return strategyDomain.evaluate(strategyId, input) as RuntimeStrategyResult;
    },
    classifyMarketRegime(positionId, jurisdiction, bars, regimeOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction)) throw new Error('market regime jurisdiction is not granted to this position');
      if (!position.capabilities.includes('strategy:evaluate')) throw new Error('position lacks strategy:evaluate capability');
      return requireAsseService(domainServices, 'market regime').detectMarketRegime(bars, regimeOptions);
    },
    async recordStrategyOutcome(positionId, jurisdiction, outcome) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:record')) {
        throw new Error('position lacks required strategy performance recording capability or jurisdiction');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      return options.strategyPerformance.record({ ...outcome, tenantId });
    },
    async strategyPosterior(positionId, jurisdiction, accountId, strategyId, marketRegime) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:read')) {
        throw new Error('position lacks authorized strategy performance read scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      return options.strategyPerformance.posterior({ tenantId, accountId, strategyId, marketRegime });
    },
    async rankOpportunities(positionId, jurisdiction, accountId, candidates, limits) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:rank')) {
        throw new Error('position lacks authorized strategy ranking scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      const scored: OpportunityCandidate[] = await Promise.all(candidates.map(async (candidate) => {
        const definition = strategyDomain?.getDefinition(candidate.strategyId) ?? null;
        if (!definition || definition.status !== 'INTEGRATED') throw new Error(`strategy is not execution-ready for ranking: ${candidate.strategyId}`);
        const posterior = await options.strategyPerformance!.posterior({ tenantId, accountId, strategyId: candidate.strategyId, marketRegime: candidate.marketRegime });
        if (!posterior.ok) throw new Error(`strategy posterior unavailable: ${posterior.error}`);
        return { ...candidate, posterior: { mean: posterior.posterior.mean, stddev: posterior.posterior.stddev, observations: posterior.observations.n } };
      }));
      return requireAsseService(domainServices, 'opportunity ranking').selectOpportunities(scored, limits);
    },
    async qualifyAlert(positionId, jurisdiction, accountId, input) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:rank')) {
        throw new Error('position lacks authorized strategy ranking scope');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      if (input.alert.strategyId.length === 0 || input.alert.instrument.length === 0) throw new Error('alert identity is invalid');
      const posterior = await options.strategyPerformance.posterior({ tenantId, accountId, strategyId: input.alert.strategyId, marketRegime: input.marketRegime });
      if (!posterior.ok) return { ok: false, reason: `posterior_unavailable:${posterior.error}`, executionAuthorized: false };
      return requireAsseService(domainServices, 'alert qualification').qualifyStrategyAlert({ ...input, posterior: { mean: posterior.posterior.mean, stddev: posterior.posterior.stddev, observations: posterior.observations.n } });
    },
    estimateVerifiedExecutionCosts(positionId, jurisdiction, request) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:prepare')) {
        throw new Error('position lacks authorized order:prepare scope');
      }
      return resolveVerifiedCostsInternal(request);
    },
    async qualifyAlertWithVerifiedCosts(positionId, jurisdiction, accountId, request) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) ||
          !position.capabilities.includes('strategy:rank') || !position.capabilities.includes('order:prepare')) {
        throw new Error('position lacks authorized strategy:rank or order:prepare scope');
      }
      if (!request?.alert || request.alert.strategyId.length === 0 || request.alert.instrument.length === 0) {
        throw new Error('alert identity is invalid');
      }
      if (!options.strategyPerformance) throw new Error('strategy performance persistence is not configured');
      const resolved = resolveVerifiedCostsInternal({
        brokerId: request.brokerId,
        instrument: request.alert.instrument,
        entry: request.entry,
        stop: request.stop,
        quantity: request.quantity,
        now: request.now,
        ...(request.assetClass === undefined ? {} : { assetClass: request.assetClass }),
        ...(request.spread === undefined ? {} : { spread: request.spread }),
        ...(request.bidDepth === undefined ? {} : { bidDepth: request.bidDepth }),
        ...(request.askDepth === undefined ? {} : { askDepth: request.askDepth }),
      });
      if (!resolved.ok) return { ok: false, reason: resolved.reason, executionAuthorized: false };
      const posterior = await options.strategyPerformance.posterior({
        tenantId, accountId, strategyId: request.alert.strategyId, marketRegime: request.marketRegime,
      });
      if (!posterior.ok) return { ok: false, reason: `posterior_unavailable:${posterior.error}`, executionAuthorized: false };
      const { entry, stop, quantity, ...cost } = resolved.costInput;
      return requireAsseService(domainServices, 'alert qualification').qualifyStrategyAlert({
        alert: request.alert,
        direction: request.direction,
        entry,
        stop,
        target: request.target,
        quantity,
        requiredCapital: request.requiredCapital,
        marketRegime: request.marketRegime,
        posterior: { mean: posterior.posterior.mean, stddev: posterior.posterior.stddev, observations: posterior.observations.n },
        cost,
        missingDataCount: request.missingDataCount,
        quoteIssueCount: request.quoteIssueCount,
      });
    },
    async registerTradingAccount(positionId, jurisdiction, input) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction)) {
        throw new Error('trading account jurisdiction is not granted to this position');
      }
      if (!position.capabilities.includes('order:submit')) {
        throw new Error('position lacks authorized order:submit scope');
      }
      if (!accountLedger) throw new Error('trading account persistence is not configured');
      return accountLedger.openAccount({ ...input, tenantId });
    },
    async getTradingAccount(positionId, jurisdiction, accountId) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:monitor')) {
        throw new Error('position lacks authorized order:monitor scope');
      }
      if (!options.accounts) throw new Error('trading account persistence is not configured');
      return options.accounts.get(tenantId, accountId);
    },
    async submitTradingOrder(positionId, jurisdiction, input) {
      return withTradingSubmissionLock(async () => {
        const position = positions.get(positionId);
        if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:submit')) {
          throw new Error('position lacks authorized order:submit scope');
        }
        if (!orderLifecycle) throw new Error('trading order lifecycle is not configured');
        if (!input.reduceOnly) options.dailyDrawdown?.assertRiskIncreaseAllowed();
        const tradingConfig = getTradingConfiguration();
        const asset = assetRegistry?.get(input.instrument);
        if (!asset) throw new Error('trading instrument is not registered in the asset registry');
        const assetClass = assetClassFor(asset.assetClass);
        if (!assetClass) throw new Error(`unsupported configured trading asset class: ${asset.assetClass}`);
        const authorization = authorizeTradingActivity(tradingConfig, {
          operation: 'order.submit', assetClass, autonomous: true, shortSelling: input.direction === 'SHORT',
          margin: input.margin, overnight: input.overnight, extendedHours: input.extendedHours,
        });
        options.tradingConfigurationAudit?.({ version: tradingConfigurationSnapshot?.version ?? 'unknown', decision: 'autonomous-order-submit', allowed: authorization.allowed, reason: authorization.reason });
        if (!authorization.allowed) throw new Error(`trading configuration denied order: ${authorization.reason}`);
        if (!options.tradingLossExposure) throw new Error('configured loss limits require a trusted risk exposure provider');
        const lossExposure = await options.tradingLossExposure({ ...input, tenantId });
        const lossDecision = evaluateConfiguredLossLimits(tradingConfig, lossExposure);
        options.tradingConfigurationAudit?.({ version: tradingConfigurationSnapshot?.version ?? 'unknown', decision: 'loss-limits', allowed: lossDecision.allowed, reason: lossDecision.reason });
        if (!lossDecision.allowed) throw new Error(`trading configuration denied order: ${lossDecision.reason}`);
        if (tradingConfig.maxOpenPositions > 0 && (!options.positionRepository || !options.orders)) {
          throw new Error('trading configuration cannot atomically verify MAX_OPEN_POSITIONS without position and order persistence');
        }
        if (tradingConfig.maxOpenPositions > 0 && options.positionRepository && options.orders) {
          const openPositions = await options.positionRepository.listOpen(tenantId, input.accountId);
          const pendingOrders = await options.orders.list(tenantId, { accountId: input.accountId, openOnly: true });
          if (!enforceOpenPositionLimit(tradingConfig, openPositions.length + pendingOrders.length)) {
            throw new Error('trading configuration denied order: MAX_OPEN_POSITIONS reached');
          }
        }
        return orderLifecycle.submit({ ...input, tenantId });
      });
    },
    async getTradingOrder(positionId, jurisdiction, orderId) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:monitor')) {
        throw new Error('position lacks authorized order:monitor scope');
      }
      if (!options.orders) throw new Error('trading order persistence is not configured');
      return options.orders.get(tenantId, orderId);
    },
    async listTradingOrders(positionId, jurisdiction, filter) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:monitor')) {
        throw new Error('position lacks authorized order:monitor scope');
      }
      if (!options.orders) throw new Error('trading order persistence is not configured');
      return options.orders.list(tenantId, filter);
    },
    async reconcileTradingOrder(positionId, jurisdiction, orderId, report) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:monitor')) {
        throw new Error('position lacks authorized order:monitor scope');
      }
      if (!orderLifecycle) throw new Error('trading order lifecycle is not configured');
      return orderLifecycle.reconcile(tenantId, orderId, report);
    },
    async cancelTradingOrder(positionId, jurisdiction, orderId, cancelOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:cancel')) {
        throw new Error('position lacks authorized order:cancel scope');
      }
      if (!orderLifecycle) throw new Error('trading order lifecycle is not configured');
      return orderLifecycle.cancelOrder(tenantId, orderId, cancelOptions);
    },
    async recoverTradingState(positionId, jurisdiction, recoveryOptions) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('order:monitor')) {
        throw new Error('position lacks authorized order:monitor scope');
      }
      if (!orderLifecycle) throw new Error('trading order lifecycle is not configured');
      return orderLifecycle.recoverOrders(tenantId, recoveryOptions);
    },
    async registerPositionFromFill(positionId, jurisdiction, input) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:record')) {
        throw new Error('position lacks authorized strategy performance recording scope');
      }
      if (!positionTracker) throw new Error('position outcome tracking is not configured');
      return positionTracker.registerFromFill({ ...input, tenantId });
    },
    async applyPositionQuote(positionId, jurisdiction, input) {
      const position = positions.get(positionId);
      if (!position || !position.jurisdiction.includes(jurisdiction) || !position.capabilities.includes('strategy:performance:record')) {
        throw new Error('position lacks authorized strategy performance recording scope');
      }
      if (!positionTracker) throw new Error('position outcome tracking is not configured');
      return positionTracker.applyQuote({ ...input, tenantId });
    },
    async compileAndPersistAssignment(assignment) {
      if (!stateStore) throw new Error('durable state store is not configured');
      const context = this.compileAssignment(assignment);
      const record: StateWrite<unknown> = {
        tenantId,
        namespace: 'assignments',
        id: assignment.id,
        payload: {
          assignmentId: assignment.id,
          positionId: assignment.positionId,
          jurisdiction: assignment.jurisdiction,
          context: {
            included: context.included,
            excluded: context.excluded,
            totalTokens: context.totalTokens,
            compilerVersion: context.compilerVersion,
            manifestVersion: context.manifestVersion,
            manifest: context.manifest,
            accounting: context.accounting,
            manifestVerified: verifyManifest(context.manifest),
          },
          preparedAt: new Date().toISOString(),
        },
      };
      const saved = await stateStore.save(record, null);
      return { context, record: saved };
    },
    listSops() {
      return sops.list();
    },
    resolveSop(idOrAction) {
      return sops.resolve(idOrAction);
    },
    async executeWorkflow(input) {
      return workflowExecutor.start({
        workflowId: input.workflowId,
        tenantId,
        positionId: input.positionId,
        jurisdiction: input.jurisdiction,
        input: input.input,
        ...(input.context === undefined ? {} : { context: input.context }),
        ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.approvals === undefined ? {} : { approvals: input.approvals }),
      });
    },
    async resumeWorkflow(runId) {
      return workflowExecutor.resume(tenantId, runId);
    },
    async pauseWorkflow(runId, reason) {
      return workflowExecutor.pause(tenantId, runId, reason);
    },
    async cancelWorkflow(runId, reason) {
      return workflowExecutor.cancel(tenantId, runId, reason);
    },
    async workflowRun(runId) {
      return workflowExecutor.getRun(tenantId, runId);
    },
    async listWorkflowRuns(filter) {
      return workflowExecutor.listRuns(tenantId, filter);
    },
    async processOwnerCommand(request) {
      if (!ownerCommandService) throw new Error('owner command processing is not configured');
      return ownerCommandService.process(request);
    },
    async ownerIntervene(request) {
      if (!request || typeof request !== 'object') throw new Error('owner intervention request is required');
      if (typeof request.positionId !== 'string' || request.positionId.trim() === '' ||
          typeof request.jurisdiction !== 'string' || request.jurisdiction.trim() === '' ||
          !['PAUSE', 'RESUME', 'CANCEL', 'RECOVER'].includes(request.intervention)) {
        throw new Error('owner intervention requires position, jurisdiction and supported intervention');
      }
      const completedAt = request.now ?? Date.now();
      if (!Number.isFinite(completedAt)) throw new Error('owner intervention clock is invalid');
      const authorization = authorizeCapability(options.organization, {
        tenantId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        capability: 'owner:command',
        approvalRequired: false,
        now: completedAt,
      });
      audit({
        kind: 'authorization',
        decisionId: authorization.decisionId,
        tenantId,
        positionId: request.positionId,
        jurisdiction: request.jurisdiction,
        capability: 'owner:command',
        allowed: authorization.allowed,
        reasons: authorization.reasons,
        occurredAt: completedAt,
      });
      if (!authorization.allowed) {
        return {
          allowed: false,
          intervention: request.intervention,
          decisionId: authorization.decisionId,
          reasons: authorization.reasons,
          completedAt,
        };
      }
      if (request.intervention === 'RECOVER') {
        const recovery = await recoveryCoordinator.recover(tenantId, {
          ...(request.recovery ?? {}),
          now: request.recovery?.now ?? completedAt,
        });
        return {
          allowed: true,
          intervention: request.intervention,
          decisionId: authorization.decisionId,
          reasons: [],
          completedAt,
          recovery,
        };
      }
      if (typeof request.runId !== 'string' || request.runId.trim() === '') {
        throw new Error(`owner ${request.intervention.toLowerCase()} requires a workflow run id`);
      }
      const reason = typeof request.reason === 'string' && request.reason.trim()
        ? request.reason.trim()
        : `owner_intervention:${request.intervention.toLowerCase()}`;
      const run = request.intervention === 'PAUSE'
        ? await workflowExecutor.pause(tenantId, request.runId, reason)
        : request.intervention === 'RESUME'
          ? await workflowExecutor.resume(tenantId, request.runId)
          : await workflowExecutor.cancel(tenantId, request.runId, reason);
      return {
        allowed: true,
        intervention: request.intervention,
        decisionId: authorization.decisionId,
        reasons: [],
        completedAt,
        run,
      };
    },
    executionDiagnostics() {
      return {
        workflowPersistence: options.workflowRepository ? 'DURABLE' : 'IN_MEMORY',
        sopCount: sops.list().length,
        workflowCount: workflows.list().length,
        scheduler: scheduler.snapshot(),
        ownerCommandsConfigured: ownerCommandService !== null,
        auditEvents,
        dispatchAuditEvents: capabilityDispatcher.listAudit().length,
        resourceRegistries: configuredResourceRegistries,
      };
    },
    adapterDiagnostics() {
      return {
        hermes: options.adapters?.hermes !== undefined,
        discord: options.adapters?.discord !== undefined,
        mcp: options.adapters?.mcp !== undefined,
        provider: options.adapters?.provider !== undefined,
        supabase: options.adapters?.supabase !== undefined,
        auditEvents: adapterAuditEvents.length,
      };
    },
    adapterAuditLog() {
      return adapterAuditEvents.map((event) => ({ ...event, reasons: [...event.reasons] }));
    },
    async invokeAgent(request) {
      const adapter = options.adapters?.hermes;
      if (!adapter) throw new Error('hermes adapter is not configured');
      if (!request || typeof request !== 'object') throw new Error('agent invocation request is required');
      const evaluatedAt = request.now ?? Date.now();
      const capability = 'agent:run';
      const authorization = authorizeAdapterCall(request.positionId, request.jurisdiction, capability, evaluatedAt);
      const base = {
        allowed: authorization.allowed, completed: false, decisionId: authorization.decisionId,
        reasons: [...authorization.reasons],
      };
      if (!authorization.allowed) {
        recordAdapterAudit({
          adapter: 'hermes', operation: 'runTurn', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
          decisionId: authorization.decisionId, reasons: authorization.reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
        });
        return base;
      }
      const manifest = request.context?.manifest;
      const contextValid = manifest !== undefined && verifyManifest(manifest) &&
        manifest.positionId === request.positionId && manifest.jurisdiction === request.jurisdiction &&
        manifest.assignmentId === request.assignmentId;
      if (!contextValid) {
        const reasons = ['invalid_context_manifest'];
        recordAdapterAudit({
          adapter: 'hermes', operation: 'runTurn', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
          decisionId: authorization.decisionId, reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
        });
        return { ...base, allowed: false, reasons };
      }
      const authority = resolveRuntimeAuthority(options.organization, request.positionId);
      try {
        const result = await adapter.runTurn({
          authorization: adapterAuthorization(authorization.decisionId, capability),
          assignmentId: request.assignmentId,
          positionId: request.positionId,
          jurisdiction: request.jurisdiction,
          contextManifestId: manifest.manifestId,
          contextDigest: manifest.textDigest,
          messages: request.messages,
          authorizedCapabilities: authority.capabilities,
          ...(request.maxTurns === undefined ? {} : { maxTurns: request.maxTurns }),
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
          ...(request.timeoutMs === undefined ? {} : { timeoutMs: request.timeoutMs }),
        });
        const completed = result.status === 'COMPLETED';
        const outcome = result.status === 'TIMEOUT' ? 'TIMEOUT' : completed ? 'COMPLETED' : 'FAILED';
        recordAdapterAudit({
          adapter: 'hermes', operation: 'runTurn', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed,
          decisionId: authorization.decisionId, reasons: [], outcome,
          ...(result.error === undefined ? {} : { error: result.error }), occurredAt: evaluatedAt,
        });
        return {
          ...base, allowed: true, completed, result,
          ...(result.error === undefined ? {} : { error: result.error }),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'adapter_call_failed';
        recordAdapterAudit({
          adapter: 'hermes', operation: 'runTurn', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed: false,
          decisionId: authorization.decisionId, reasons: [], outcome: 'FAILED', error: message, occurredAt: evaluatedAt,
        });
        throw error;
      }
    },
    async invokeModel(request) {
      return invokeModelInternal(request);
    },
    async sendCommunication(request) {
      const adapter = options.adapters?.discord;
      if (!adapter) throw new Error('discord adapter is not configured');
      if (!request || typeof request !== 'object') throw new Error('communication request is required');
      const evaluatedAt = request.now ?? Date.now();
      const capability = 'communication:send';
      const authorization = authorizeAdapterCall(request.positionId, request.jurisdiction, capability, evaluatedAt);
      const base = {
        allowed: authorization.allowed, completed: false, decisionId: authorization.decisionId,
        reasons: [...authorization.reasons],
      };
      if (!authorization.allowed) {
        recordAdapterAudit({
          adapter: 'discord', operation: 'send', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
          decisionId: authorization.decisionId, reasons: authorization.reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
        });
        return base;
      }
      try {
        const result = await adapter.send({
          authorization: adapterAuthorization(authorization.decisionId, capability),
          channelId: request.channelId,
          content: request.content,
          ...(request.correlationId === undefined ? {} : { correlationId: request.correlationId }),
        });
        recordAdapterAudit({
          adapter: 'discord', operation: 'send', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed: true,
          decisionId: authorization.decisionId, reasons: [], outcome: 'COMPLETED', occurredAt: evaluatedAt,
        });
        return { ...base, allowed: true, completed: true, result };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'adapter_call_failed';
        recordAdapterAudit({
          adapter: 'discord', operation: 'send', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed: false,
          decisionId: authorization.decisionId, reasons: [], outcome: 'FAILED', error: message, occurredAt: evaluatedAt,
        });
        throw error;
      }
    },
    async invokeMcpTool(request) {
      const adapter = options.adapters?.mcp;
      if (!adapter) throw new Error('mcp adapter is not configured');
      if (!mcpRegistry) throw new Error('mcp registry is not configured');
      if (!request || typeof request !== 'object') throw new Error('mcp invocation request is required');
      if (typeof request.capability !== 'string' || request.capability.trim() === '') throw new Error('mcp invocation requires capability');
      const evaluatedAt = request.now ?? Date.now();
      const capability = request.capability;
      const authorization = authorizeAdapterCall(request.positionId, request.jurisdiction, capability, evaluatedAt);
      const base = {
        allowed: authorization.allowed, completed: false, decisionId: authorization.decisionId,
        reasons: [...authorization.reasons],
      };
      if (!authorization.allowed) {
        recordAdapterAudit({
          adapter: 'mcp', operation: 'call', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
          decisionId: authorization.decisionId, reasons: authorization.reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
        });
        return base;
      }
      const discovered = mcpRegistry.discover({ positionId: request.positionId, capabilities: [capability] });
      const tool = discovered.find((candidate) => candidate.serverId === request.serverId && candidate.name === request.toolName);
      if (!tool || !tool.operationalCapabilities.includes(capability)) {
        const reasons = ['mcp_tool_not_available'];
        recordAdapterAudit({
          adapter: 'mcp', operation: 'call', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: false, completed: false,
          decisionId: authorization.decisionId, reasons, outcome: 'DENIED', occurredAt: evaluatedAt,
        });
        return { ...base, allowed: false, reasons };
      }
      try {
        const result = await adapter.call({
          authorization: adapterAuthorization(authorization.decisionId, capability),
          serverId: request.serverId,
          toolName: request.toolName,
          arguments: request.arguments,
        });
        const completed = result.status === 'OK';
        recordAdapterAudit({
          adapter: 'mcp', operation: 'call', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed,
          decisionId: authorization.decisionId, reasons: [], outcome: completed ? 'COMPLETED' : 'FAILED',
          ...(result.error === undefined ? {} : { error: result.error }), occurredAt: evaluatedAt,
        });
        return {
          ...base, allowed: true, completed, result,
          ...(result.error === undefined ? {} : { error: result.error }),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'adapter_call_failed';
        recordAdapterAudit({
          adapter: 'mcp', operation: 'call', positionId: request.positionId,
          jurisdiction: request.jurisdiction, capability, allowed: true, completed: false,
          decisionId: authorization.decisionId, reasons: [], outcome: 'FAILED', error: message, occurredAt: evaluatedAt,
        });
        throw error;
      }
    },
    resourceDiagnostics() {
      return {
        assets: assetRegistry ? assetRegistry.list().length : null,
        brokers: brokerIndex ? brokerIndex.list().length : null,
        executableBrokers: brokerIndex ? brokerIndex.list({ executableOnly: true }).length : null,
        mcpServers: mcpRegistry ? mcpRegistry.listServers().length : null,
        mcpTools: mcpRegistry ? mcpRegistry.listTools().length : null,
        genericResources: resourceRegistry !== null,
      };
    },
    listAssets(filter) {
      return assetRegistry ? assetRegistry.list(filter) : [];
    },
    getAsset(id) {
      return assetRegistry ? assetRegistry.get(id) : null;
    },
    listBrokers(filter) {
      return brokerIndex ? brokerIndex.list(filter) : [];
    },
    getBroker(id) {
      return brokerIndex ? brokerIndex.get(id) : null;
    },
    listMcpServers() {
      return mcpRegistry ? mcpRegistry.listServers() : [];
    },
    listMcpTools(serverId) {
      return mcpRegistry ? mcpRegistry.listTools(serverId) : [];
    },
    discoverMcpTools(positionId, jurisdiction, capabilities) {
      if (!mcpRegistry) throw new Error('mcp registry is not configured');
      const position = positions.get(positionId);
      if (!position) throw new Error(`unknown position id: ${positionId}`);
      if (!position.jurisdiction.includes(jurisdiction)) {
        throw new Error(`mcp discovery jurisdiction is not granted to position ${position.id}`);
      }
      if (!Array.isArray(capabilities) || capabilities.some((item) => typeof item !== 'string' || item.trim() === '')) {
        throw new Error('mcp discovery requires capability names');
      }
      const authority = resolveRuntimeAuthority(options.organization, positionId);
      if (capabilities.some((capability) => !authority.capabilities.includes(capability))) {
        throw new Error(`position ${position.id} lacks requested mcp discovery capability`);
      }
      return mcpRegistry.discover({ positionId, capabilities });
    },
    async dispatchCapability(request) {
      return capabilityDispatcher.dispatch(request);
    },
    async recoverWorkflows(recoveryOptions = {}) {
      return recoveryCoordinator.recover(tenantId, recoveryOptions);
    },
    effectiveAuthority(positionId) {
      return resolveRuntimeAuthority(options.organization, positionId);
    },
    delegationDecision(input) {
      if (!options.delegations) throw new Error('delegation registry is not configured');
      if (input.tenantId !== tenantId) throw new Error('delegation tenant mismatch');
      return options.delegations.check({ ...input, tenantId });
    },
  };
}

export function createHpccRuntimeFromConfig(
  value: unknown,
  countTokens: TokenCounter,
  stateStore?: RuntimeStateStore,
  strategyDomain?: StrategyDomainPort,
): HpccRuntime {
  const config = parseRuntimeConfig(value);
  return createHpccRuntime({
    tenantId: config.tenantId,
    organization: config.organization,
    contextSources: config.contextSources,
    countTokens,
    stateStore,
    ...(strategyDomain === undefined ? {} : { strategyDomain }),
  });
}
