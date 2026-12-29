import { createHash } from 'node:crypto';

export type TradingAssetClass = 'equity' | 'options' | 'crypto' | 'forex' | 'futures';
export interface TradingConfiguration {
  tradingEnabled: boolean;
  autonomousTradingEnabled: boolean;
  equityTradingEnabled: boolean;
  optionsTradingEnabled: boolean;
  cryptoTradingEnabled: boolean;
  forexTradingEnabled: boolean;
  futuresTradingEnabled: boolean;
  shortSellingEnabled: boolean;
  marginTradingEnabled: boolean;
  overnightPositionsEnabled: boolean;
  extendedHoursTradingEnabled: boolean;
  maxOpenPositions: number;
  maxDailyLossPct: number;
  maxPerTradeLossPct: number;
  maxAggregateLossPct: number;
}
export const SUPPORTED_TRADING_ENVIRONMENT_KEYS = [
  'TRADING_ENABLED', 'AUTONOMOUS_TRADING_ENABLED', 'EQUITY_TRADING_ENABLED', 'OPTIONS_TRADING_ENABLED',
  'CRYPTO_TRADING_ENABLED', 'FOREX_TRADING_ENABLED', 'FUTURES_TRADING_ENABLED', 'SHORT_SELLING_ENABLED',
  'MARGIN_TRADING_ENABLED', 'OVERNIGHT_POSITIONS_ENABLED', 'EXTENDED_HOURS_TRADING_ENABLED',
  'MAX_OPEN_POSITIONS', 'MAX_DAILY_LOSS_PCT', 'MAX_PER_TRADE_LOSS_PCT', 'MAX_AGGREGATE_LOSS_PCT',
] as const;
export type TradingEnvironment = Record<string, string | undefined>;
const BOOLEAN_KEYS = {
  TRADING_ENABLED: 'tradingEnabled', AUTONOMOUS_TRADING_ENABLED: 'autonomousTradingEnabled',
  EQUITY_TRADING_ENABLED: 'equityTradingEnabled', OPTIONS_TRADING_ENABLED: 'optionsTradingEnabled',
  CRYPTO_TRADING_ENABLED: 'cryptoTradingEnabled', FOREX_TRADING_ENABLED: 'forexTradingEnabled',
  FUTURES_TRADING_ENABLED: 'futuresTradingEnabled', SHORT_SELLING_ENABLED: 'shortSellingEnabled',
  MARGIN_TRADING_ENABLED: 'marginTradingEnabled', OVERNIGHT_POSITIONS_ENABLED: 'overnightPositionsEnabled',
  EXTENDED_HOURS_TRADING_ENABLED: 'extendedHoursTradingEnabled',
} as const;
const NUMBER_KEYS = {
  MAX_OPEN_POSITIONS: 'maxOpenPositions', MAX_DAILY_LOSS_PCT: 'maxDailyLossPct',
  MAX_PER_TRADE_LOSS_PCT: 'maxPerTradeLossPct', MAX_AGGREGATE_LOSS_PCT: 'maxAggregateLossPct',
} as const;
export function parseTradingConfiguration(env: TradingEnvironment): TradingConfiguration {
  if (!env || typeof env !== 'object') throw new Error('trading configuration environment is required');
  const result: Record<string, boolean | number> = {};
  for (const [key, property] of Object.entries(BOOLEAN_KEYS)) {
    const value = env[key];
    if (value !== 'true' && value !== 'false') throw new Error(`${key} must be explicitly set to true or false`);
    result[property] = value === 'true';
  }
  for (const [key, property] of Object.entries(NUMBER_KEYS)) {
    const raw = env[key];
    if (typeof raw !== 'string' || raw.trim() === '' || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) {
      throw new Error(`${key} must be an explicit non-negative number`);
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`${key} must be finite`);
    if (key === 'MAX_OPEN_POSITIONS') {
      if (!Number.isSafeInteger(value)) throw new Error('MAX_OPEN_POSITIONS must be a non-negative safe integer');
    } else if (value > 100) throw new Error(`${key} must be between 0 and 100`);
    result[property] = value;
  }
  return result as unknown as TradingConfiguration;
}
export interface TradingConfigurationAuditEvent { version: string; keys: string[]; loadedAt: number }
export interface TradingConfigurationSnapshot { version: string; loadedAt: number; configuration: TradingConfiguration }
export function tradingConfigurationVersion(configuration: TradingConfiguration): string {
  if (!configuration || typeof configuration !== 'object') throw new Error('trading configuration is required');
  for (const key of Object.values(BOOLEAN_KEYS)) {
    if (typeof configuration[key] !== 'boolean') throw new Error(`trading configuration ${key} must be boolean`);
  }
  if (!Number.isSafeInteger(configuration.maxOpenPositions) || configuration.maxOpenPositions < 0) {
    throw new Error('trading configuration maxOpenPositions must be a non-negative safe integer');
  }
  for (const key of ['maxDailyLossPct', 'maxPerTradeLossPct', 'maxAggregateLossPct'] as const) {
    if (!Number.isFinite(configuration[key]) || configuration[key] < 0 || configuration[key] > 100) {
      throw new Error(`trading configuration ${key} must be between 0 and 100`);
    }
  }
  const canonical = Object.keys(configuration).sort().map((key) => [key, configuration[key as keyof TradingConfiguration]]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
export function loadTradingConfiguration(
  env: TradingEnvironment,
  audit?: (event: TradingConfigurationAuditEvent) => void,
  now = Date.now(),
): TradingConfigurationSnapshot {
  if (!Number.isFinite(now)) throw new Error('trading configuration audit timestamp must be finite');
  const configuration = Object.freeze(parseTradingConfiguration(env));
  const version = tradingConfigurationVersion(configuration);
  const snapshot = Object.freeze({ version, loadedAt: now, configuration });
  audit?.({ version, keys: [...Object.keys(BOOLEAN_KEYS), ...Object.keys(NUMBER_KEYS)].sort(), loadedAt: now });
  return snapshot;
}
export function authorizeTradingActivity(config: TradingConfiguration, request: {
  operation: string; assetClass: TradingAssetClass; autonomous?: boolean; shortSelling?: boolean;
  margin?: boolean; overnight?: boolean; extendedHours?: boolean;
}): { allowed: boolean; reason: string } {
  if (!config.tradingEnabled) return { allowed: false, reason: 'TRADING_ENABLED=false' };
  if (request.autonomous && !config.autonomousTradingEnabled) return { allowed: false, reason: 'AUTONOMOUS_TRADING_ENABLED=false' };
  const assetEnabled: Record<TradingAssetClass, boolean> = {
    equity: config.equityTradingEnabled, options: config.optionsTradingEnabled,
    crypto: config.cryptoTradingEnabled, forex: config.forexTradingEnabled, futures: config.futuresTradingEnabled,
  };
  if (!assetEnabled[request.assetClass]) return { allowed: false, reason: `${request.assetClass.toUpperCase()}_TRADING_ENABLED=false` };
  for (const [requested, enabled, key] of [
    [request.shortSelling, config.shortSellingEnabled, 'SHORT_SELLING_ENABLED'],
    [request.margin, config.marginTradingEnabled, 'MARGIN_TRADING_ENABLED'],
    [request.overnight, config.overnightPositionsEnabled, 'OVERNIGHT_POSITIONS_ENABLED'],
    [request.extendedHours, config.extendedHoursTradingEnabled, 'EXTENDED_HOURS_TRADING_ENABLED'],
  ] as const) if (requested && !enabled) return { allowed: false, reason: `${key}=false` };
  return { allowed: true, reason: 'authorized_by_owner_configuration' };
}
export function evaluateConfiguredLossLimits(config: TradingConfiguration, exposure: {
  dailyLossPct: number; proposedTradeLossPct: number; aggregateLossPct: number;
}): { allowed: boolean; reason: string } {
  for (const [key, value] of Object.entries(exposure)) {
    if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error(`${key} must be a finite percentage between 0 and 100`);
  }
  if (config.maxDailyLossPct > 0 && exposure.dailyLossPct >= config.maxDailyLossPct) return { allowed: false, reason: 'MAX_DAILY_LOSS_PCT' };
  if (config.maxPerTradeLossPct > 0 && exposure.proposedTradeLossPct > config.maxPerTradeLossPct) return { allowed: false, reason: 'MAX_PER_TRADE_LOSS_PCT' };
  if (config.maxAggregateLossPct > 0 && exposure.aggregateLossPct + exposure.proposedTradeLossPct > config.maxAggregateLossPct) {
    return { allowed: false, reason: 'MAX_AGGREGATE_LOSS_PCT' };
  }
  return { allowed: true, reason: 'loss_limits_satisfied' };
}

export function enforceOpenPositionLimit(config: TradingConfiguration, currentOpenPositions: number): boolean {
  if (!Number.isSafeInteger(currentOpenPositions) || currentOpenPositions < 0) throw new Error('current open position count must be a non-negative integer');
  return config.maxOpenPositions === 0 || currentOpenPositions < config.maxOpenPositions;
}
