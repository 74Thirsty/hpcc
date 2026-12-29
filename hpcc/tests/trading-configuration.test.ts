import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTradingConfiguration, authorizeTradingActivity, enforceOpenPositionLimit } from '../core/application/trading-configuration.ts';

const values = {
  TRADING_ENABLED: 'true', AUTONOMOUS_TRADING_ENABLED: 'true',
  EQUITY_TRADING_ENABLED: 'true', OPTIONS_TRADING_ENABLED: 'false', CRYPTO_TRADING_ENABLED: 'false',
  FOREX_TRADING_ENABLED: 'false', FUTURES_TRADING_ENABLED: 'false', SHORT_SELLING_ENABLED: 'false',
  MARGIN_TRADING_ENABLED: 'false', OVERNIGHT_POSITIONS_ENABLED: 'false', EXTENDED_HOURS_TRADING_ENABLED: 'false',
  MAX_OPEN_POSITIONS: '0', MAX_DAILY_LOSS_PCT: '1', MAX_PER_TRADE_LOSS_PCT: '0.5', MAX_AGGREGATE_LOSS_PCT: '3',
};

test('parses required boolean and percentage settings and zero means unlimited positions', () => {
  const config = parseTradingConfiguration(values);
  assert.equal(config.equityTradingEnabled, true);
  assert.equal(config.maxOpenPositions, 0);
  assert.equal(enforceOpenPositionLimit(config, 500), true);
  assert.equal(enforceOpenPositionLimit({ ...config, maxOpenPositions: 2 }, 2), false);
});

test('disabled and revoked permissions deny execution while enabled classes do not require per-trade approval', () => {
  const config = parseTradingConfiguration(values);
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity' }).allowed, true);
  assert.equal(authorizeTradingActivity(config, { operation: 'autonomous.trade', assetClass: 'equity' }).allowed, true);
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'crypto' }).allowed, false);
  assert.equal(authorizeTradingActivity({ ...config, tradingEnabled: false }, { operation: 'order.submit', assetClass: 'equity' }).allowed, false);
});

test('enforces all configured loss ceilings against measured percentage exposures', async () => {
  const { evaluateConfiguredLossLimits } = await import('../core/application/trading-configuration.ts');
  const config = parseTradingConfiguration(values);
  assert.equal(evaluateConfiguredLossLimits(config, { dailyLossPct: 0.9, proposedTradeLossPct: 0.4, aggregateLossPct: 2.5 }).allowed, true);
  assert.equal(evaluateConfiguredLossLimits(config, { dailyLossPct: 1, proposedTradeLossPct: 0.4, aggregateLossPct: 2.5 }).reason, 'MAX_DAILY_LOSS_PCT');
  assert.equal(evaluateConfiguredLossLimits(config, { dailyLossPct: 0, proposedTradeLossPct: 0.6, aggregateLossPct: 0 }).reason, 'MAX_PER_TRADE_LOSS_PCT');
  assert.equal(evaluateConfiguredLossLimits(config, { dailyLossPct: 0, proposedTradeLossPct: 0.4, aggregateLossPct: 2.7 }).reason, 'MAX_AGGREGATE_LOSS_PCT');
});

test('enforces activity flags and keeps owner commands distinct from autonomous activity', () => {
  const config = parseTradingConfiguration({ ...values, AUTONOMOUS_TRADING_ENABLED: 'false' });
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity', autonomous: false }).allowed, true);
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity', autonomous: true }).reason, 'AUTONOMOUS_TRADING_ENABLED=false');
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity', margin: true }).reason, 'MARGIN_TRADING_ENABLED=false');
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity', overnight: true }).reason, 'OVERNIGHT_POSITIONS_ENABLED=false');
  assert.equal(authorizeTradingActivity(config, { operation: 'order.submit', assetClass: 'equity', extendedHours: true }).reason, 'EXTENDED_HOURS_TRADING_ENABLED=false');
});

test('each permission setting independently controls its corresponding authorization path', () => {
  const enabled = parseTradingConfiguration({
    ...values, OPTIONS_TRADING_ENABLED: 'true', CRYPTO_TRADING_ENABLED: 'true', FOREX_TRADING_ENABLED: 'true', FUTURES_TRADING_ENABLED: 'true',
    SHORT_SELLING_ENABLED: 'true', MARGIN_TRADING_ENABLED: 'true', OVERNIGHT_POSITIONS_ENABLED: 'true', EXTENDED_HOURS_TRADING_ENABLED: 'true',
  });
  for (const assetClass of ['equity', 'options', 'crypto', 'forex', 'futures'] as const) {
    assert.equal(authorizeTradingActivity(enabled, { operation: 'order.submit', assetClass, autonomous: false }).allowed, true, assetClass);
  }
  const denied: Array<{ key: keyof typeof values; request: Parameters<typeof authorizeTradingActivity>[1] }> = [
    { key: 'TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', autonomous: false } },
    { key: 'AUTONOMOUS_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', autonomous: true } },
    { key: 'EQUITY_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', autonomous: false } },
    { key: 'OPTIONS_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'options', autonomous: false } },
    { key: 'CRYPTO_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'crypto', autonomous: false } },
    { key: 'FOREX_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'forex', autonomous: false } },
    { key: 'FUTURES_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'futures', autonomous: false } },
    { key: 'SHORT_SELLING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', shortSelling: true } },
    { key: 'MARGIN_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', margin: true } },
    { key: 'OVERNIGHT_POSITIONS_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', overnight: true } },
    { key: 'EXTENDED_HOURS_TRADING_ENABLED', request: { operation: 'order.submit', assetClass: 'equity', extendedHours: true } },
  ];
  for (const item of denied) {
    const config = parseTradingConfiguration({ ...values, [item.key]: 'false' });
    assert.equal(authorizeTradingActivity(config, item.request).allowed, false, item.key);
  }
});

test('loads one frozen configuration snapshot and emits value-free audit metadata', async () => {
  const { loadTradingConfiguration } = await import('../core/application/trading-configuration.ts');
  const events: Array<{ version: string; keys: string[] }> = [];
  const snapshot = loadTradingConfiguration(values, (event) => events.push(event));
  assert.equal(Object.isFrozen(snapshot.configuration), true);
  assert.equal(events.length, 1);
  assert.equal(events[0]?.version, snapshot.version);
  assert.deepEqual(events[0]?.keys.sort(), Object.keys(values).sort());
  assert.equal(JSON.stringify(events).includes('MAX_DAILY_LOSS_PCT": "1'), false);
  const revoked = loadTradingConfiguration({ ...values, TRADING_ENABLED: 'false' });
  assert.notEqual(revoked.version, snapshot.version);
  assert.equal(authorizeTradingActivity(revoked.configuration, { operation: 'order.submit', assetClass: 'equity' }).allowed, false);
});

test('rejects invalid values for every supported boolean and numeric setting', () => {
  const booleanKeys = [
    'TRADING_ENABLED', 'AUTONOMOUS_TRADING_ENABLED', 'EQUITY_TRADING_ENABLED', 'OPTIONS_TRADING_ENABLED',
    'CRYPTO_TRADING_ENABLED', 'FOREX_TRADING_ENABLED', 'FUTURES_TRADING_ENABLED', 'SHORT_SELLING_ENABLED',
    'MARGIN_TRADING_ENABLED', 'OVERNIGHT_POSITIONS_ENABLED', 'EXTENDED_HOURS_TRADING_ENABLED',
  ] as const;
  for (const key of booleanKeys) assert.throws(() => parseTradingConfiguration({ ...values, [key]: 'TRUE' }), new RegExp(key));
  for (const key of ['MAX_OPEN_POSITIONS', 'MAX_DAILY_LOSS_PCT', 'MAX_PER_TRADE_LOSS_PCT', 'MAX_AGGREGATE_LOSS_PCT'] as const) {
    assert.throws(() => parseTradingConfiguration({ ...values, [key]: 'NaN' }), new RegExp(key));
  }
});

test('rejects missing, malformed, and out-of-range configuration values', () => {
  assert.throws(() => parseTradingConfiguration({ ...values, OPTIONS_TRADING_ENABLED: undefined }), /OPTIONS_TRADING_ENABLED/);
  assert.throws(() => parseTradingConfiguration({ ...values, TRADING_ENABLED: 'yes' }), /TRADING_ENABLED/);
  assert.throws(() => parseTradingConfiguration({ ...values, MAX_OPEN_POSITIONS: '-1' }), /MAX_OPEN_POSITIONS/);
  assert.throws(() => parseTradingConfiguration({ ...values, MAX_DAILY_LOSS_PCT: '101' }), /MAX_DAILY_LOSS_PCT/);
});
