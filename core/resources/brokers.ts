import type { AssetClass } from './assets.ts';

export type BrokerStatus = 'UNVERIFIED' | 'VERIFIED_TEST' | 'VERIFIED_PRODUCTION' | 'DISABLED';

export interface BrokerDefinition {
  id: string;
  name: string;
  status: BrokerStatus;
  assetClasses: AssetClass[];
  orderTypes: string[];
  capabilities: string[];
  accountTypes: string[];
  apiAvailable: boolean;
  mcpServerIds: string[];
  fees: Record<string, number | string>;
  spreadConsiderations: string[];
  fractionalTrading: boolean;
  minimumOrders: Record<string, number | string>;
  tradingHours: string[];
  settlement: string[];
  restrictions: string[];
  authentication: { mode: string; credentialReference?: string };
  version: number;
}

export interface BrokerFilter {
  assetClass?: AssetClass;
  executableOnly?: boolean;
}

export interface BrokerIndex {
  get(id: string): BrokerDefinition | null;
  list(filter?: BrokerFilter): BrokerDefinition[];
  upsert(broker: BrokerDefinition): void;
}

const STATUSES = new Set<BrokerStatus>(['UNVERIFIED', 'VERIFIED_TEST', 'VERIFIED_PRODUCTION', 'DISABLED']);
const ASSET_CLASSES = new Set<AssetClass>([
  'equities', 'etfs', 'options', 'cryptocurrency', 'foreign-exchange',
  'futures', 'commodities', 'fixed-income', 'market-indices',
]);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validate(value: unknown): asserts value is BrokerDefinition {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('invalid broker definition');
  const broker = value as Partial<BrokerDefinition>;
  if (!nonEmpty(broker.id) || !nonEmpty(broker.name) || !STATUSES.has(broker.status as BrokerStatus) ||
      !Array.isArray(broker.assetClasses) || broker.assetClasses.length === 0 ||
      broker.assetClasses.some((assetClass) => !ASSET_CLASSES.has(assetClass)) ||
      !stringArray(broker.orderTypes) || !stringArray(broker.capabilities) || !stringArray(broker.accountTypes) ||
      typeof broker.apiAvailable !== 'boolean' || !stringArray(broker.mcpServerIds) || !record(broker.fees) ||
      !Object.values(broker.fees).every((fee) => (typeof fee === 'number' && Number.isFinite(fee) && fee >= 0) || nonEmpty(fee)) ||
      !stringArray(broker.spreadConsiderations) || typeof broker.fractionalTrading !== 'boolean' ||
      !record(broker.minimumOrders) || !Object.values(broker.minimumOrders).every((minimum) =>
        (typeof minimum === 'number' && Number.isFinite(minimum) && minimum >= 0) || nonEmpty(minimum)) ||
      !stringArray(broker.tradingHours) || !stringArray(broker.settlement) || !stringArray(broker.restrictions) ||
      !record(broker.authentication) || !nonEmpty(broker.authentication.mode) ||
      (broker.authentication.credentialReference !== undefined && !nonEmpty(broker.authentication.credentialReference)) ||
      !Number.isSafeInteger(broker.version) || (broker.version as number) < 1) {
    throw new Error('invalid broker definition');
  }
}

function copy(broker: BrokerDefinition): BrokerDefinition {
  return {
    ...broker,
    assetClasses: [...broker.assetClasses], orderTypes: [...broker.orderTypes],
    capabilities: [...broker.capabilities], accountTypes: [...broker.accountTypes],
    mcpServerIds: [...broker.mcpServerIds], fees: { ...broker.fees },
    spreadConsiderations: [...broker.spreadConsiderations], minimumOrders: { ...broker.minimumOrders },
    tradingHours: [...broker.tradingHours], settlement: [...broker.settlement],
    restrictions: [...broker.restrictions], authentication: { ...broker.authentication },
  };
}

function verifiedForTesting(status: BrokerStatus): boolean {
  return status === 'VERIFIED_TEST' || status === 'VERIFIED_PRODUCTION';
}

export function createBrokerIndex(initial: readonly BrokerDefinition[]): BrokerIndex {
  if (!Array.isArray(initial)) throw new Error('broker definitions must be an array');
  const brokers = new Map<string, BrokerDefinition>();
  for (const broker of initial) {
    validate(broker);
    if (brokers.has(broker.id)) throw new Error(`duplicate broker id: ${broker.id}`);
    brokers.set(broker.id, copy(broker));
  }
  return {
    get(id) {
      if (!nonEmpty(id)) throw new Error('invalid broker id');
      const broker = brokers.get(id);
      return broker ? copy(broker) : null;
    },
    list(filter = {}) {
      return [...brokers.values()]
        .filter((broker) => broker.status !== 'DISABLED')
        .filter((broker) => !filter.assetClass || broker.assetClasses.includes(filter.assetClass))
        .filter((broker) => filter.executableOnly !== true || verifiedForTesting(broker.status))
        .sort((a, b) => a.id.localeCompare(b.id)).map(copy);
    },
    upsert(broker) {
      validate(broker);
      const previous = brokers.get(broker.id);
      if (previous && broker.version <= previous.version) throw new Error(`broker version must increase: ${broker.id}`);
      brokers.set(broker.id, copy(broker));
    },
  };
}
