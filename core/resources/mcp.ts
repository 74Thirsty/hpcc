export type McpVerification = 'UNVERIFIED' | 'TEST_VERIFIED' | 'PRODUCTION_VERIFIED';
export type McpHealth = 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE' | 'UNKNOWN';
export type McpToolClassification = 'READ' | 'WRITE' | 'FINANCIAL_SIDE_EFFECT' | 'OPERATIONAL_SIDE_EFFECT';

export interface McpServerDefinition {
  id: string;
  purpose: string;
  connection: { method: 'https' | 'stdio'; endpoint?: string; command?: string };
  authentication: { required: boolean; method: string };
  available: boolean;
  health: McpHealth;
  verification: McpVerification;
  rateLimit: Record<string, number>;
  cost: { unit: string; amount: number; currency?: string };
  version: number;
}

export interface McpToolDefinition {
  id: string;
  serverId: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  operationalCapabilities: string[];
  allowedPositionIds: string[];
  classification: McpToolClassification;
  sideEffects: string[];
  version: number;
}

export interface McpDiscoveryQuery {
  positionId: string;
  capabilities: string[];
}

export interface McpRegistry {
  listServers(): McpServerDefinition[];
  listTools(serverId?: string): McpToolDefinition[];
  discover(query: McpDiscoveryQuery): McpToolDefinition[];
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function serverCopy(server: McpServerDefinition): McpServerDefinition {
  return { ...server, connection: { ...server.connection }, authentication: { ...server.authentication }, rateLimit: { ...server.rateLimit }, cost: { ...server.cost } };
}
function toolCopy(tool: McpToolDefinition): McpToolDefinition {
  return { ...tool, inputSchema: structuredClone(tool.inputSchema), outputSchema: structuredClone(tool.outputSchema),
    operationalCapabilities: [...tool.operationalCapabilities], allowedPositionIds: [...tool.allowedPositionIds], sideEffects: [...tool.sideEffects] };
}
function validateServer(server: unknown): asserts server is McpServerDefinition {
  if (!object(server)) throw new Error('invalid mcp server definition');
  const item = server as Partial<McpServerDefinition>;
  const allowedServerKeys = new Set(['id', 'purpose', 'connection', 'authentication', 'available', 'health', 'verification', 'rateLimit', 'cost', 'version']);
  if (Object.keys(item).some((key) => !allowedServerKeys.has(key))) throw new Error('credentials must not appear in mcp registry');
  const connection = item.connection;
  const auth = item.authentication;
  if (object(connection) && Object.keys(connection).some((key) => !['method', 'endpoint', 'command'].includes(key))) {
    throw new Error('credentials must not appear in mcp registry');
  }
  if (object(auth) && Object.keys(auth).some((key) => !['required', 'method'].includes(key))) {
    throw new Error('credentials must not appear in mcp registry');
  }
  if (!nonEmpty(item.id) || !nonEmpty(item.purpose) || !object(connection) ||
      (connection.method !== 'https' && connection.method !== 'stdio') || !object(auth) ||
      typeof auth.required !== 'boolean' || !nonEmpty(auth.method) || typeof item.available !== 'boolean' ||
      !['HEALTHY', 'DEGRADED', 'UNAVAILABLE', 'UNKNOWN'].includes(String(item.health)) ||
      !['UNVERIFIED', 'TEST_VERIFIED', 'PRODUCTION_VERIFIED'].includes(String(item.verification)) ||
      !object(item.rateLimit) || !Object.values(item.rateLimit).every((value) => Number.isFinite(value) && value >= 0) ||
      !object(item.cost) || !nonEmpty(item.cost.unit) || !Number.isFinite(item.cost.amount) || item.cost.amount < 0 ||
      !Number.isSafeInteger(item.version) || (item.version as number) < 1) throw new Error('invalid mcp server definition');
  if (connection.method === 'https') {
    if (!nonEmpty(connection.endpoint)) throw new Error('invalid mcp server definition');
    let url: URL;
    try { url = new URL(connection.endpoint); } catch { throw new Error('invalid mcp server definition'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('credentials must not appear in mcp registry');
  } else if (!nonEmpty(connection.command) || connection.endpoint !== undefined) {
    throw new Error('invalid mcp server definition');
  }
}
function validateTool(tool: unknown): asserts tool is McpToolDefinition {
  if (!object(tool)) throw new Error('invalid mcp tool definition');
  const item = tool as Partial<McpToolDefinition>;
  if (!nonEmpty(item.id) || !nonEmpty(item.serverId) || !nonEmpty(item.name) || !nonEmpty(item.description) ||
      !object(item.inputSchema) || !object(item.outputSchema) ||
      !Array.isArray(item.operationalCapabilities) || !item.operationalCapabilities.every(nonEmpty) ||
      !Array.isArray(item.allowedPositionIds) || !item.allowedPositionIds.every(nonEmpty) ||
      !['READ', 'WRITE', 'FINANCIAL_SIDE_EFFECT', 'OPERATIONAL_SIDE_EFFECT'].includes(String(item.classification)) ||
      !Array.isArray(item.sideEffects) || !item.sideEffects.every(nonEmpty) ||
      !Number.isSafeInteger(item.version) || (item.version as number) < 1) throw new Error('invalid mcp tool definition');
}

export function createMcpRegistry(servers: readonly McpServerDefinition[], tools: readonly McpToolDefinition[]): McpRegistry {
  if (!Array.isArray(servers) || !Array.isArray(tools)) throw new Error('mcp registry inputs must be arrays');
  const serverById = new Map<string, McpServerDefinition>();
  for (const server of servers) {
    validateServer(server);
    if (serverById.has(server.id)) throw new Error(`duplicate mcp server id: ${server.id}`);
    serverById.set(server.id, serverCopy(server));
  }
  const toolById = new Map<string, McpToolDefinition>();
  for (const tool of tools) {
    validateTool(tool);
    if (!serverById.has(tool.serverId)) throw new Error(`unknown server for mcp tool: ${tool.serverId}`);
    if (toolById.has(tool.id)) throw new Error(`duplicate mcp tool id: ${tool.id}`);
    toolById.set(tool.id, toolCopy(tool));
  }
  const eligible = (tool: McpToolDefinition): boolean => {
    const server = serverById.get(tool.serverId)!;
    return server.available && server.health === 'HEALTHY' &&
      (server.verification === 'TEST_VERIFIED' || server.verification === 'PRODUCTION_VERIFIED');
  };
  return {
    listServers: () => [...serverById.values()].map(serverCopy),
    listTools: (serverId) => [...toolById.values()].filter((tool) => !serverId || tool.serverId === serverId).map(toolCopy),
    discover(query) {
      if (!query || !nonEmpty(query.positionId) || !Array.isArray(query.capabilities) || !query.capabilities.every(nonEmpty)) {
        throw new Error('invalid mcp discovery query');
      }
      const capabilities = new Set(query.capabilities);
      return [...toolById.values()]
        .filter((tool) => eligible(tool) &&
          (tool.allowedPositionIds.length === 0 || tool.allowedPositionIds.includes(query.positionId)) &&
          tool.operationalCapabilities.some((capability) => capabilities.has(capability)))
        .sort((a, b) => a.id.localeCompare(b.id)).map(toolCopy);
    },
  };
}
