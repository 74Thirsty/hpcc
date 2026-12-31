import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createWebCommandCenterServer, type WebCommandCenterServer } from '../../web/command-center.ts';
import { ASSE_RUNTIME_SERVICES } from '../../adapters/asse/runtime-services.ts';
import { STRATAGEM_STRATEGY_DOMAIN } from '../../adapters/stratagem/strategy-domain.ts';
import type { StateRecord, StateWrite } from '../persistence/state-store.ts';
import { StateConflictError } from '../persistence/state-store.ts';
import type { WorkflowRun, WorkflowRunRepository, WorkflowStatus } from '../execution/state.ts';
import { createHpccRuntime, parseRuntimeConfig, type HpccRuntime, type RuntimeConfig } from './index.ts';
import { parseApplicationConfiguration, type ApplicationConfiguration } from './config.ts';
import { DailyDrawdownController, type BrokerageEquitySnapshot } from './daily-drawdown.ts';
import { authorizeCapability } from '../governance/authorization.ts';
import { createMcpAdapter, type McpAdapter } from '../../adapters/mcp/adapter.ts';
import { createBrokerageMcpAdapter, DEFAULT_BROKERAGE_TOOL_MAP, parseBrokerageToolMap, type BrokerageMcpAdapter } from '../../adapters/integrations/brokerage.ts';
import { createFileTokenProvider, createMcpHttpTransport } from '../../adapters/integrations/mcp-http.ts';
import { createHermesAdapter, type HermesAdapter } from '../../adapters/hermes/adapter.ts';
import { createHermesGatewayTransport } from '../../adapters/hermes/gateway-transport.ts';
import { loadCanonicalOrganization } from '../organization/canonical.ts';

export interface OperationalApplicationOptions {
  configPath?: string;
  statePath?: string;
  commandCenterHost?: string;
  commandCenterPort?: number;
  commandCenterToken?: string;
  tickIntervalMs?: number;
  now?: () => number;
  log?: (message: string) => void;
  brokerageEquity?: () => Promise<BrokerageEquitySnapshot>;
}

export interface OperationalStatus {
  state: 'STARTING' | 'RUNNING' | 'STOPPING' | 'STOPPED' | 'FAILED';
  startedAt?: number;
  stoppedAt?: number;
  lastTickAt?: number;
  ticks: number;
  failures: number;
  restrictions: string[];
}

interface PersistedOperationalState {
  status: OperationalStatus;
  lastShutdown?: { at: number; reason: string };
  lastHealth?: ReturnType<HpccRuntime['health']>;
}

const DEFAULT_CONFIG: RuntimeConfig = {
  tenantId: 'stratagem',
  organization: {
    organizationId: 'stratagem',
    positions: [
      {
        id: 'owner',
        departmentId: 'executive',
        parentPositionId: null,
        jurisdiction: ['org:all'],
        capabilities: ['context:read', 'context:compile', 'strategy:evaluate', 'strategy:surveillance:read', 'strategy:surveillance:manage',
          'market-data:read', 'brokerage:account:read', 'brokerage:portfolio:read', 'brokerage:positions:read', 'brokerage:orders:read',
          'brokerage:transactions:read', 'brokerage:order:preview', 'brokerage:order:submit', 'brokerage:order:cancel', 'brokerage:fees:read'],
      },
    ],
  },
  contextSources: [
    {
      id: 'owner-rules',
      version: 'runtime-default-1',
      layer: 0,
      authority: 'APPROVED',
      required: true,
      text: 'Owner authorization, governance restrictions, and fail-closed operation apply.',
      positionIds: [],
      jurisdictions: [],
    },
  ],
};

class FileStateStore {
  private readonly file: string;
  private records = new Map<string, StateRecord>();

  private constructor(file: string, records: readonly StateRecord[]) {
    this.file = file;
    for (const record of records) this.records.set(this.key(record.tenantId, record.namespace, record.id), record);
  }

  static async open(file: string): Promise<FileStateStore> {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as { records?: unknown };
      const records = Array.isArray(parsed.records) ? parsed.records.filter(FileStateStore.isRecord) : [];
      return new FileStateStore(file, records);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === 'ENOENT') return new FileStateStore(file, []);
      throw new Error(`operational state cannot be read: ${error instanceof Error ? error.message : 'invalid state file'}`);
    }
  }

  async save(record: StateWrite<unknown>, expectedVersion: number | null): Promise<StateRecord<unknown>> {
    const key = this.key(record.tenantId, record.namespace, record.id);
    const previous = this.records.get(key);
    if ((previous?.version ?? null) !== expectedVersion) throw new Error('operational state version conflict');
    const next: StateRecord = { ...structuredClone(record), version: (previous?.version ?? 0) + 1 };
    this.records.set(key, next);
    await this.flush();
    return structuredClone(next);
  }

  version(tenantId: string, namespace: string, id: string): number | null {
    return this.records.get(this.key(tenantId, namespace, id))?.version ?? null;
  }

  get<T = unknown>(tenantId: string, namespace: string, id: string): StateRecord<T> | null {
    const record = this.records.get(this.key(tenantId, namespace, id));
    return record ? structuredClone(record) as StateRecord<T> : null;
  }

  list<T = unknown>(tenantId: string, namespace: string): StateRecord<T>[] {
    return [...this.records.values()]
      .filter((record) => record.tenantId === tenantId && record.namespace === namespace)
      .map((record) => structuredClone(record) as StateRecord<T>);
  }

  private async flush(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify({ version: 1, records: [...this.records.values()] }, null, 2), { mode: 0o600 });
    await rename(temporary, this.file);
  }

  private key(tenantId: string, namespace: string, id: string): string { return `${tenantId}\0${namespace}\0${id}`; }
  private static isRecord(value: unknown): value is StateRecord {
    if (!value || typeof value !== 'object') return false;
    const item = value as Partial<StateRecord>;
    return typeof item.tenantId === 'string' && typeof item.namespace === 'string' && typeof item.id === 'string'
      && typeof item.version === 'number' && Number.isSafeInteger(item.version) && item.version > 0 && 'payload' in item;
  }
}

class FileWorkflowRunRepository implements WorkflowRunRepository {
  private readonly store: FileStateStore;

  constructor(store: FileStateStore) { this.store = store; }

  async get(tenantId: string, runId: string): Promise<WorkflowRun | null> {
    return this.store.get<WorkflowRun>(tenantId, 'workflows', runId)?.payload ?? null;
  }

  async findByRunKey(tenantId: string, workflowId: string, idempotencyKey: string): Promise<WorkflowRun | null> {
    return (this.store.list<WorkflowRun>(tenantId, 'workflows').find(({ payload }) =>
      payload.workflowId === workflowId && payload.idempotencyKey === idempotencyKey)?.payload) ?? null;
  }

  async save(run: WorkflowRun, expectedVersion: number | null): Promise<WorkflowRun> {
    try {
      const record = await this.store.save({ tenantId: run.tenantId, namespace: 'workflows', id: run.runId, payload: run }, expectedVersion);
      return { ...structuredClone(record.payload as WorkflowRun), version: record.version };
    } catch (error) {
      if (error instanceof Error && /version conflict|already exists/.test(error.message)) throw new StateConflictError(error.message);
      throw error;
    }
  }

  async list(tenantId: string, filter: { status?: WorkflowStatus } = {}): Promise<WorkflowRun[]> {
    return this.store.list<WorkflowRun>(tenantId, 'workflows')
      .map(({ payload, version }) => ({ ...payload, version }))
      .filter((run) => filter.status === undefined || run.status === filter.status)
      .sort((left, right) => left.createdAt - right.createdAt || left.runId.localeCompare(right.runId));
  }
}

export class OperationalApplication {
  private readonly options: Required<Pick<OperationalApplicationOptions, 'now' | 'log'>> & OperationalApplicationOptions;
  private readonly status: OperationalStatus = { state: 'STARTING', ticks: 0, failures: 0, restrictions: [] };
  private runtime?: HpccRuntime;
  private commandCenter?: WebCommandCenterServer;
  private stateStore?: FileStateStore;
  private timer?: NodeJS.Timeout;
  private stopping?: Promise<void>;
  private checkpointWrite: Promise<void> = Promise.resolve();
  private stateVersion: number | null = null;
  private applicationConfiguration?: ApplicationConfiguration;
  private dailyDrawdown?: DailyDrawdownController;
  private brokerageMcp?: BrokerageMcpAdapter;
  private mcpAdapter?: McpAdapter;
  private hermesAdapter?: HermesAdapter;

  constructor(options: OperationalApplicationOptions = {}) {
    this.options = { ...options, now: options.now ?? (() => Date.now()), log: options.log ?? ((message) => process.stdout.write(`${message}\n`)) };
  }

  getStatus(): OperationalStatus { return structuredClone(this.status); }
  getRuntime(): HpccRuntime { if (!this.runtime) throw new Error('HPCC application is not initialized'); return this.runtime; }
  commandCenterUrl(): string | null {
    const address = this.commandCenter?.server.address();
    return typeof address === 'object' && address ? `http://${address.address}:${address.port}` : null;
  }

  async start(): Promise<void> {
    if (this.status.state !== 'STARTING') throw new Error(`cannot start application from ${this.status.state}`);
    const now = this.options.now();
    this.status.startedAt = now;
    this.applicationConfiguration = this.loadApplicationConfiguration();
    const config = await this.loadConfig();
    const statePath = resolve(this.options.statePath ?? this.applicationConfiguration.operational.stateFile);
    this.stateStore = await FileStateStore.open(statePath);
    await this.connectConfiguredBrokerage(config);
    await this.connectConfiguredHermes();
    if (this.applicationConfiguration.operational.dailyDrawdownLimitPct > 0) {
      this.dailyDrawdown = new DailyDrawdownController(config.tenantId, this.applicationConfiguration.operational.dailyDrawdownLimitPct,
        this.applicationConfiguration.operational.dailyRollover, this.stateStore);
      await this.dailyDrawdown.recover();
      if (!this.options.brokerageEquity) this.addRestrictions('brokerage equity snapshot is unavailable; daily drawdown enforcement cannot be refreshed');
    }
    const adapters = {
      ...(this.mcpAdapter ? { mcp: this.mcpAdapter } : {}),
      ...(this.hermesAdapter ? { hermes: this.hermesAdapter } : {}),
    };
    this.runtime = createHpccRuntime({
      ...config,
      countTokens: (text) => Math.ceil(text.length / 4),
      stateStore: this.stateStore,
      workflowRepository: new FileWorkflowRunRepository(this.stateStore),
      runtimeServices: ASSE_RUNTIME_SERVICES,
      strategyDomain: STRATAGEM_STRATEGY_DOMAIN,
      applicationConfiguration: this.applicationConfiguration,
      ...(this.dailyDrawdown ? { dailyDrawdown: this.dailyDrawdown } : {}),
      ...(Object.keys(adapters).length > 0 ? { adapters } : {}),
    });
    this.stateVersion = this.stateStore.version(this.runtime.health().organizationId, 'hpcc', 'operational');
    const health = this.runtime.health();
    this.addRestrictions(health.checks.marketData === 'BLOCKED' ? 'market-data dependency is unavailable; surveillance is not ingesting fabricated events' : undefined);
    this.addRestrictions(health.checks.brokerage === 'BLOCKED' ? 'brokerage dependency is unavailable; execution is fail-closed' : undefined);
    this.addRestrictions(health.checks.resources === 'BLOCKED' ? 'resource registries are unavailable or not configured' : undefined);
    this.addRestrictions(this.brokerageMcp ? undefined : 'configured brokerage MCP synchronization is unavailable');
    this.addRestrictions(!this.options.commandCenterToken && !process.env.HPCC_COMMAND_CENTER_TOKEN ? 'Command Center disabled; HPCC_COMMAND_CENTER_TOKEN is not configured' : undefined);
    await this.persistCheckpoint('startup');
    await this.recover();
    await this.startCommandCenter();
    this.status.state = 'RUNNING';
    this.log(`HPCC operational application running: health=${health.status} tradingReady=${health.tradingReady}`);
    for (const restriction of this.status.restrictions) this.log(`HPCC restriction: ${restriction}`);
    this.timer = setInterval(() => { void this.tick(); }, this.options.tickIntervalMs ?? this.applicationConfiguration.operational.tickIntervalMs);
    this.timer.unref();
  }

  async stop(reason = 'authorized shutdown'): Promise<void> {
    if (this.stopping) return this.stopping;
    this.stopping = (async () => {
      if (this.status.state === 'STOPPED') return;
      this.status.state = 'STOPPING';
      if (this.timer) clearInterval(this.timer);
      if (this.commandCenter && this.commandCenter.server.listening) {
        await new Promise<void>((resolveStop, reject) => this.commandCenter!.server.close((error) => error ? reject(error) : resolveStop()));
      }
      await this.persistCheckpoint(reason);
      this.status.state = 'STOPPED';
      this.status.stoppedAt = this.options.now();
      this.log(`HPCC stopped: ${reason}`);
    })();
    return this.stopping;
  }

  private async tick(): Promise<void> {
    if (!this.runtime || this.status.state !== 'RUNNING') return;
    this.status.ticks += 1;
    this.status.lastTickAt = this.options.now();
    try {
      if (this.dailyDrawdown && this.options.brokerageEquity) {
        const status = await this.dailyDrawdown.refresh(await this.options.brokerageEquity());
        if (!status.riskIncreaseAllowed) this.addRestrictions('daily drawdown threshold reached; risk-increasing exposure is blocked');
      }
      await this.runtime.recoverWorkflows({ now: this.status.lastTickAt });
      await this.persistCheckpoint('heartbeat');
    } catch (error) {
      this.status.failures += 1;
      this.log(`HPCC operational tick failed: ${error instanceof Error ? error.message : 'unknown failure'}`);
      await this.persistCheckpoint('heartbeat-failure').catch(() => undefined);
    }
  }

  private async recover(): Promise<void> {
    if (!this.runtime) return;
    const recovery = await this.runtime.recoverWorkflows({ now: this.options.now() });
    this.log(`HPCC recovery complete: recovered=${recovery.recovered.length} skipped=${recovery.skipped.length} failed=${recovery.failed.length}`);
  }

  private async startCommandCenter(): Promise<void> {
    if (!this.runtime) return;
    const token = this.options.commandCenterToken ?? process.env.HPCC_COMMAND_CENTER_TOKEN;
    if (!token) return;
    this.commandCenter = createWebCommandCenterServer({
      runtime: this.runtime,
      authenticate: ({ authorization }) => authorization === `Bearer ${token}`
        ? { tenantId: this.runtime!.health().organizationId, ownerPositionId: 'owner', jurisdiction: 'org:all' }
        : null,
    });
    await new Promise<void>((resolveListen, reject) => {
      this.commandCenter!.server.once('error', reject);
      this.commandCenter!.server.listen(this.options.commandCenterPort ?? this.applicationConfiguration?.operational.commandCenterPort ?? 8787, this.options.commandCenterHost ?? this.applicationConfiguration?.operational.commandCenterHost ?? '127.0.0.1', () => resolveListen());
    });
    this.log(`HPCC Command Center connected to runtime at ${this.commandCenterUrl() ?? 'configured endpoint'}`);
  }

  private async loadConfig(): Promise<RuntimeConfig> {
    const configured = this.options.configPath ?? process.env.HPCC_CONFIG_FILE;
    if (!configured) {
      this.addRestrictions('runtime configuration file is not configured; using the safe built-in governance envelope only');
      this.log('HPCC configuration: no file configured; loading the canonical Stratagem organization registry');
      return { ...DEFAULT_CONFIG, organization: await loadCanonicalOrganization() };
    }
    const path = resolve(configured);
    try {
      return parseRuntimeConfig(JSON.parse(await readFile(path, 'utf8')) as unknown);
    } catch (error) {
      throw new Error(`runtime configuration failed at ${path}: ${error instanceof Error ? error.message : 'invalid configuration'}`);
    }
  }

  private async connectConfiguredBrokerage(config: RuntimeConfig): Promise<void> {
    const settings = this.applicationConfiguration?.operational;
    if (!settings?.brokerageMcpEndpoint || !settings.brokerageMcpServerId || !settings.brokerageMcpAuthFile) return;
    try {
      const transport = createMcpHttpTransport({ endpoint: settings.brokerageMcpEndpoint,
        authorization: createFileTokenProvider(settings.brokerageMcpAuthFile, settings.brokerageMcpServerId) });
      this.mcpAdapter = createMcpAdapter({ transport });
      const toolMap = settings.brokerageToolMapFile
        ? parseBrokerageToolMap(JSON.parse(await readFile(resolve(settings.brokerageToolMapFile), 'utf8')) as unknown)
        : DEFAULT_BROKERAGE_TOOL_MAP;
      this.brokerageMcp = createBrokerageMcpAdapter({
        mcp: this.mcpAdapter,
        serverId: settings.brokerageMcpServerId,
        tools: toolMap,
        authorize: async (capability) => {
          const decision = authorizeCapability(config.organization, { tenantId: config.tenantId, positionId: 'owner', jurisdiction: 'org:all', capability, approvalRequired: false, now: Date.now() });
          return { decisionId: decision.decisionId, capability, allowed: decision.allowed };
        },
      });
      const snapshot = await this.brokerageMcp.readSnapshot(settings.brokerageAccountId || undefined);
      const portfolio = snapshot.portfolio && typeof snapshot.portfolio === 'object' ? snapshot.portfolio as Record<string, unknown> : {};
      const value = Number(portfolio.total_value ?? portfolio.equity_value);
      this.log(`HPCC brokerage synchronization complete: accounts/portfolio/positions/orders retrieved at ${new Date(snapshot.retrievedAt).toISOString()}${Number.isFinite(value) ? ' with equity snapshot' : ''}`);
    } catch (error) {
      this.brokerageMcp = undefined;
      this.mcpAdapter = undefined;
      this.addRestrictions(`brokerage MCP synchronization failed: ${error instanceof Error ? error.message : 'unavailable'}`);
      this.log('HPCC brokerage synchronization failed; execution remains fail-closed');
    }
  }

  private async connectConfiguredHermes(): Promise<void> {
    const settings = this.applicationConfiguration?.operational;
    if (!settings?.hermesGatewayEndpoint && !settings?.hermesGatewayAuthFile) return;
    if (!settings.hermesGatewayEndpoint || !settings.hermesGatewayAuthFile) {
      this.addRestrictions('Hermes gateway is partially configured; endpoint and protected auth file are both required');
      return;
    }
    try {
      const token = await createFileTokenProvider(settings.hermesGatewayAuthFile, settings.hermesGatewayServerId)();
      if (!token) throw new Error('Hermes gateway auth token is unavailable from the configured protected file');
      const transport = createHermesGatewayTransport({
        baseUrl: settings.hermesGatewayEndpoint,
        ...(settings.hermesGatewayProfileEndpointTemplate ? { profileBaseUrlTemplate: settings.hermesGatewayProfileEndpointTemplate } : {}),
        apiKey: token,
      });
      const health = await transport.health?.();
      if (!health?.ok) throw new Error(health?.detail ?? 'Hermes gateway health check failed');
      this.hermesAdapter = createHermesAdapter({
        transport,
        verifyAuthorization: (authorization) => authorization.capability === 'agent:run' && authorization.allowed,
      });
      this.log(`HPCC Hermes gateway connected: ${health.detail ?? 'healthy'}`);
    } catch (error) {
      this.hermesAdapter = undefined;
      this.addRestrictions(`Hermes gateway unavailable: ${error instanceof Error ? error.message : 'unavailable'}`);
      this.log('HPCC Hermes gateway initialization failed; agent execution remains fail-closed');
    }
  }

  private loadApplicationConfiguration(): ApplicationConfiguration {
    const required = ['TRADING_ENABLED', 'AUTONOMOUS_TRADING_ENABLED', 'EQUITY_TRADING_ENABLED', 'OPTIONS_TRADING_ENABLED',
      'CRYPTO_TRADING_ENABLED', 'FOREX_TRADING_ENABLED', 'FUTURES_TRADING_ENABLED', 'SHORT_SELLING_ENABLED',
      'MARGIN_TRADING_ENABLED', 'OVERNIGHT_POSITIONS_ENABLED', 'EXTENDED_HOURS_TRADING_ENABLED', 'MAX_OPEN_POSITIONS',
      'MAX_DAILY_LOSS_PCT', 'MAX_PER_TRADE_LOSS_PCT', 'MAX_AGGREGATE_LOSS_PCT'];
    if (!required.some((key) => process.env[key] !== undefined)) {
      this.addRestrictions('owner trading environment is not configured; trading remains disabled');
      return parseApplicationConfiguration({ ...process.env,
        TRADING_ENABLED: 'false', AUTONOMOUS_TRADING_ENABLED: 'false', EQUITY_TRADING_ENABLED: 'false', OPTIONS_TRADING_ENABLED: 'false',
        CRYPTO_TRADING_ENABLED: 'false', FOREX_TRADING_ENABLED: 'false', FUTURES_TRADING_ENABLED: 'false', SHORT_SELLING_ENABLED: 'false',
        MARGIN_TRADING_ENABLED: 'false', OVERNIGHT_POSITIONS_ENABLED: 'false', EXTENDED_HOURS_TRADING_ENABLED: 'false',
        MAX_OPEN_POSITIONS: '0', MAX_DAILY_LOSS_PCT: '0', MAX_PER_TRADE_LOSS_PCT: '0', MAX_AGGREGATE_LOSS_PCT: '0',
      });
    }
    return parseApplicationConfiguration(process.env);
  }

  private async persistCheckpoint(reason: string): Promise<void> {
    const write = this.checkpointWrite.then(async () => {
      if (!this.stateStore || !this.runtime) return;
      const key = 'operational';
      const existing = await this.stateStore.save({ tenantId: this.runtime.health().organizationId, namespace: 'hpcc', id: key, payload: {
        status: this.getStatus(), lastShutdown: reason === 'authorized shutdown' ? { at: this.options.now(), reason } : undefined, lastHealth: this.runtime.health(),
      } satisfies PersistedOperationalState }, this.stateVersion);
      this.stateVersion = existing.version;
    });
    this.checkpointWrite = write.catch(() => undefined);
    await write;
  }

  private addRestrictions(value: string | undefined): void { if (value && !this.status.restrictions.includes(value)) this.status.restrictions.push(value); }
  private log(message: string): void { this.options.log(message); }
}
