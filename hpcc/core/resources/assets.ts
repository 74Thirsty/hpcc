export type AssetClass =
  | 'equities' | 'etfs' | 'options' | 'cryptocurrency' | 'foreign-exchange'
  | 'futures' | 'commodities' | 'fixed-income' | 'market-indices';

export interface AssetDefinition {
  id: string;
  assetClass: AssetClass;
  identifiers: Record<string, string>;
  venues: string[];
  brokerIds: string[];
  marketHours: string[];
  restrictions: string[];
  minimumOrder: Record<string, number | string>;
  liquidity: Record<string, string | number | boolean>;
  dataSources: string[];
  compatibleStrategyIds: string[];
  version: number;
}

export interface AssetRegistry {
  get(id: string): AssetDefinition | null;
  list(filter?: { assetClass?: AssetClass; venue?: string; brokerId?: string }): AssetDefinition[];
  upsert(asset: AssetDefinition): void;
}

const ASSET_CLASSES = new Set<AssetClass>([
  'equities', 'etfs', 'options', 'cryptocurrency', 'foreign-exchange',
  'futures', 'commodities', 'fixed-income', 'market-indices',
]);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validate(asset: unknown): asserts asset is AssetDefinition {
  if (typeof asset !== 'object' || asset === null || Array.isArray(asset)) throw new Error('invalid asset definition');
  const item = asset as Partial<AssetDefinition>;
  const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);
  const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!nonEmpty(item.id) || !ASSET_CLASSES.has(item.assetClass as AssetClass) ||
      !record(item.identifiers) || !Object.values(item.identifiers).every(nonEmpty) ||
      !stringArray(item.venues) || !stringArray(item.brokerIds) || !stringArray(item.marketHours) ||
      !stringArray(item.restrictions) || !record(item.minimumOrder) ||
      !Object.values(item.minimumOrder).every((value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0) || nonEmpty(value)) ||
      !record(item.liquidity) || !stringArray(item.dataSources) || !stringArray(item.compatibleStrategyIds) ||
      !Number.isSafeInteger(item.version) || (item.version as number) < 1) {
    throw new Error('invalid asset definition');
  }
}

function copy(asset: AssetDefinition): AssetDefinition {
  return {
    ...asset,
    identifiers: { ...asset.identifiers },
    venues: [...asset.venues], brokerIds: [...asset.brokerIds], marketHours: [...asset.marketHours],
    restrictions: [...asset.restrictions], minimumOrder: { ...asset.minimumOrder },
    liquidity: { ...asset.liquidity }, dataSources: [...asset.dataSources],
    compatibleStrategyIds: [...asset.compatibleStrategyIds],
  };
}

export function createAssetRegistry(initial: readonly AssetDefinition[]): AssetRegistry {
  if (!Array.isArray(initial)) throw new Error('asset definitions must be an array');
  const assets = new Map<string, AssetDefinition>();
  for (const asset of initial) {
    validate(asset);
    if (assets.has(asset.id)) throw new Error(`duplicate asset id: ${asset.id}`);
    assets.set(asset.id, copy(asset));
  }
  return {
    get(id) {
      if (!nonEmpty(id)) throw new Error('invalid asset id');
      const asset = assets.get(id);
      return asset ? copy(asset) : null;
    },
    list(filter = {}) {
      return [...assets.values()]
        .filter((asset) => (!filter.assetClass || asset.assetClass === filter.assetClass) &&
          (!filter.venue || asset.venues.includes(filter.venue)) &&
          (!filter.brokerId || asset.brokerIds.includes(filter.brokerId)))
        .sort((a, b) => a.id.localeCompare(b.id)).map(copy);
    },
    upsert(asset) {
      validate(asset);
      const previous = assets.get(asset.id);
      if (previous && asset.version <= previous.version) throw new Error(`asset version must increase: ${asset.id}`);
      assets.set(asset.id, copy(asset));
    },
  };
}
