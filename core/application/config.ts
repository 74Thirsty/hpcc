import { readFile } from 'node:fs/promises';
import { validateOrganizationGraph, type OrganizationGraph } from '../organization/registry.ts';
import type { ContextSourceDefinition } from '../context/compiler.ts';
import { parseTradingConfiguration, type TradingConfiguration, type TradingEnvironment } from './trading-configuration.ts';

export interface OperationalConfiguration {
  stateFile: string;
  tickIntervalMs: number;
  commandCenterHost: string;
  commandCenterPort: number;
  dailyRollover: string;
  dailyDrawdownLimitPct: number;
  surveillanceIntervalMs: number;
  marketDataIntervalMs: number;
  brokerageProvider: string;
  brokerageAccountId: string;
  marketDataProvider: string;
  modelProvider: string;
  modelId: string;
  brokerageMcpServerId: string;
  brokerageMcpEndpoint: string;
  brokerageMcpAuthFile: string;
  marketDataMcpServerId: string;
  marketDataMcpEndpoint: string;
  brokerageToolMapFile: string;
  hermesGatewayEndpoint: string;
  hermesGatewayProfileEndpointTemplate: string;
  hermesGatewayAuthFile: string;
  hermesGatewayServerId: string;
  maxCapitalAllocationPct: number;
  maxPositionNotional: number;
  maxPositionSizePct: number;
  maxHoldingPeriodMinutes: number;
}

export interface ApplicationConfiguration {
  trading: TradingConfiguration;
  operational: OperationalConfiguration;
}

/** Loads a dotenv file without overriding variables supplied by the process/service manager. */
export async function loadDotEnv(path = process.env.HPCC_ENV_FILE ?? '.env'): Promise<void> {
  let contents: string;
  try { contents = await readFile(path, 'utf8'); }
  catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return;
    throw new Error(`environment file cannot be read: ${path}`);
  }
  for (const [index, raw] of contents.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) throw new Error(`invalid environment file entry at ${path}:${index + 1}`);
    let value = match[2]!.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

const text = (env: TradingEnvironment, key: string, fallback: string): string => {
  const value = env[key];
  if (value === undefined || value.trim() === '') return fallback;
  return value.trim();
};

const nonNegative = (env: TradingEnvironment, key: string, fallback: number): number => {
  const raw = env[key] ?? String(fallback);
  if (!/^\d+(?:\.\d+)?$/.test(raw)) throw new Error(`${key} must be a non-negative number`);
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${key} must be finite`);
  return value;
};

const positiveInteger = (env: TradingEnvironment, key: string, fallback: number): number => {
  const value = nonNegative(env, key, fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${key} must be a positive safe integer`);
  return value;
};

function parseRollover(value: string): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error('HPCC_DAILY_ROLLOVER must use HH:MM in UTC');
  return value;
}

export function parseApplicationConfiguration(env: TradingEnvironment): ApplicationConfiguration {
  const trading = parseTradingConfiguration(env);
  const dailyDrawdownLimitPct = nonNegative(env, 'DAILY_DRAWDOWN_LIMIT_PCT', 0);
  if (dailyDrawdownLimitPct > 100) throw new Error('DAILY_DRAWDOWN_LIMIT_PCT must be between 0 and 100');
  const maxCapitalAllocationPct = nonNegative(env, 'MAX_CAPITAL_ALLOCATION_PCT', 0);
  if (maxCapitalAllocationPct > 100) throw new Error('MAX_CAPITAL_ALLOCATION_PCT must be between 0 and 100');
  const maxPositionSizePct = nonNegative(env, 'MAX_POSITION_SIZE_PCT', 0);
  if (maxPositionSizePct > 100) throw new Error('MAX_POSITION_SIZE_PCT must be between 0 and 100');
  return {
    trading,
    operational: {
      stateFile: text(env, 'HPCC_STATE_FILE', './state/hpcc-operational.json'),
      tickIntervalMs: positiveInteger(env, 'HPCC_TICK_INTERVAL_MS', 15_000),
      commandCenterHost: text(env, 'HPCC_COMMAND_CENTER_HOST', '127.0.0.1'),
      commandCenterPort: positiveInteger(env, 'HPCC_COMMAND_CENTER_PORT', 8787),
      dailyRollover: parseRollover(text(env, 'HPCC_DAILY_ROLLOVER', '00:00')),
      dailyDrawdownLimitPct,
      surveillanceIntervalMs: positiveInteger(env, 'HPCC_SURVEILLANCE_INTERVAL_MS', 60_000),
      marketDataIntervalMs: positiveInteger(env, 'HPCC_MARKET_DATA_INTERVAL_MS', 5_000),
      brokerageProvider: text(env, 'HPCC_BROKERAGE_PROVIDER', ''),
      brokerageAccountId: text(env, 'HPCC_BROKERAGE_ACCOUNT_ID', ''),
      marketDataProvider: text(env, 'HPCC_MARKET_DATA_PROVIDER', ''),
      modelProvider: text(env, 'HPCC_MODEL_PROVIDER', ''),
      modelId: text(env, 'HPCC_MODEL_ID', ''),
      brokerageMcpServerId: text(env, 'HPCC_BROKERAGE_MCP_SERVER_ID', ''),
      brokerageMcpEndpoint: text(env, 'HPCC_BROKERAGE_MCP_ENDPOINT', ''),
      brokerageMcpAuthFile: text(env, 'HPCC_BROKERAGE_MCP_AUTH_FILE', ''),
      marketDataMcpServerId: text(env, 'HPCC_MARKET_DATA_MCP_SERVER_ID', ''),
      marketDataMcpEndpoint: text(env, 'HPCC_MARKET_DATA_MCP_ENDPOINT', ''),
      brokerageToolMapFile: text(env, 'HPCC_BROKERAGE_TOOL_MAP_FILE', ''),
      hermesGatewayEndpoint: text(env, 'HPCC_HERMES_GATEWAY_ENDPOINT', ''),
      hermesGatewayProfileEndpointTemplate: text(env, 'HPCC_HERMES_GATEWAY_PROFILE_ENDPOINT_TEMPLATE', ''),
      hermesGatewayAuthFile: text(env, 'HPCC_HERMES_GATEWAY_AUTH_FILE', ''),
      hermesGatewayServerId: text(env, 'HPCC_HERMES_GATEWAY_SERVER_ID', 'hermes'),
      maxCapitalAllocationPct,
      maxPositionNotional: nonNegative(env, 'MAX_POSITION_NOTIONAL', 0),
      maxPositionSizePct,
      maxHoldingPeriodMinutes: nonNegative(env, 'MAX_HOLDING_PERIOD_MINUTES', 0),
    },
  };
}

export interface RuntimeConfig {
  tenantId: string;
  organization: OrganizationGraph;
  contextSources: ContextSourceDefinition[];
}

export function parseRuntimeConfig(value: unknown): RuntimeConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('runtime configuration must be an object');
  }
  const input = value as Partial<RuntimeConfig>;
  if (typeof input.tenantId !== 'string' || input.tenantId.trim() === '') {
    throw new Error('runtime tenant id is required');
  }
  const graph = input.organization;
  const validation = validateOrganizationGraph(graph as OrganizationGraph);
  if (!validation.valid) throw new Error(`invalid organization: ${validation.errors.join('; ')}`);
  if (!Array.isArray(input.contextSources) || input.contextSources.length === 0) {
    throw new Error('runtime context sources must be a non-empty array');
  }
  const seen = new Set<string>();
  for (const source of input.contextSources) {
    if (!source || typeof source.id !== 'string' || !source.id.trim() || seen.has(source.id)) {
      throw new Error('runtime context source identifiers must be present and unique');
    }
    seen.add(source.id);
    if (source.required && source.authority !== 'APPROVED') {
      throw new Error(`mandatory context source ${source.id} must be approved`);
    }
  }
  return structuredClone({ tenantId: input.tenantId, organization: graph!, contextSources: input.contextSources });
}
