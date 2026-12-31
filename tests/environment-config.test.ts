import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseApplicationConfiguration } from '../core/application/config.ts';

const EXPECTED_KEYS = [
  'HPCC_ENV_FILE', 'TRADING_ENABLED', 'AUTONOMOUS_TRADING_ENABLED', 'EQUITY_TRADING_ENABLED',
  'OPTIONS_TRADING_ENABLED', 'CRYPTO_TRADING_ENABLED', 'FOREX_TRADING_ENABLED', 'FUTURES_TRADING_ENABLED',
  'SHORT_SELLING_ENABLED', 'MARGIN_TRADING_ENABLED', 'OVERNIGHT_POSITIONS_ENABLED', 'EXTENDED_HOURS_TRADING_ENABLED',
  'MAX_OPEN_POSITIONS', 'MAX_DAILY_LOSS_PCT', 'MAX_PER_TRADE_LOSS_PCT', 'MAX_AGGREGATE_LOSS_PCT',
  'DAILY_DRAWDOWN_LIMIT_PCT', 'MAX_CAPITAL_ALLOCATION_PCT', 'MAX_POSITION_SIZE_PCT', 'MAX_POSITION_NOTIONAL',
  'MAX_HOLDING_PERIOD_MINUTES', 'HPCC_DAILY_ROLLOVER', 'HPCC_STATE_FILE', 'HPCC_TICK_INTERVAL_MS',
  'HPCC_SURVEILLANCE_INTERVAL_MS', 'HPCC_MARKET_DATA_INTERVAL_MS', 'HPCC_COMMAND_CENTER_HOST',
  'HPCC_COMMAND_CENTER_PORT', 'HPCC_COMMAND_CENTER_TOKEN', 'HPCC_CONFIG_FILE', 'HPCC_BROKERAGE_PROVIDER',
  'HPCC_BROKERAGE_ACCOUNT_ID', 'HPCC_MARKET_DATA_PROVIDER', 'HPCC_MODEL_PROVIDER', 'HPCC_MODEL_ID',
  'HPCC_BROKERAGE_MCP_SERVER_ID', 'HPCC_BROKERAGE_MCP_ENDPOINT', 'HPCC_BROKERAGE_MCP_AUTH_FILE',
  'HPCC_MARKET_DATA_MCP_SERVER_ID', 'HPCC_MARKET_DATA_MCP_ENDPOINT', 'HPCC_BROKERAGE_TOOL_MAP_FILE',
  'HPCC_HERMES_GATEWAY_ENDPOINT', 'HPCC_HERMES_GATEWAY_PROFILE_ENDPOINT_TEMPLATE', 'HPCC_HERMES_GATEWAY_AUTH_FILE', 'HPCC_HERMES_GATEWAY_SERVER_ID',
  'HPCC_TEST_DATABASE_URL',
].sort();

function parseTemplate(contents: string): Record<string, string> {
  return Object.fromEntries(contents.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('=', 2) as [string, string]));
}

test('the environment template covers every supported HPCC setting without secrets', async () => {
  const template = parseTemplate(await readFile(new URL('../.env.example', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(template).sort(), EXPECTED_KEYS);
  for (const value of Object.values(template)) assert.equal(/[\r\n]/.test(value), false);
  const config = parseApplicationConfiguration(template);
  assert.equal(config.trading.tradingEnabled, false);
  assert.equal(config.trading.autonomousTradingEnabled, false);
  assert.equal(config.trading.maxOpenPositions, 0);
  assert.equal(config.operational.dailyDrawdownLimitPct, 0);
});

test('owner environment settings remain explicit and invalid values fail closed', () => {
  const base: Record<string, string> = {
    TRADING_ENABLED: 'false', AUTONOMOUS_TRADING_ENABLED: 'false', EQUITY_TRADING_ENABLED: 'false',
    OPTIONS_TRADING_ENABLED: 'false', CRYPTO_TRADING_ENABLED: 'false', FOREX_TRADING_ENABLED: 'false',
    FUTURES_TRADING_ENABLED: 'false', SHORT_SELLING_ENABLED: 'false', MARGIN_TRADING_ENABLED: 'false',
    OVERNIGHT_POSITIONS_ENABLED: 'false', EXTENDED_HOURS_TRADING_ENABLED: 'false', MAX_OPEN_POSITIONS: '0',
    MAX_DAILY_LOSS_PCT: '0', MAX_PER_TRADE_LOSS_PCT: '0', MAX_AGGREGATE_LOSS_PCT: '0',
  };
  assert.throws(() => parseApplicationConfiguration({ ...base, TRADING_ENABLED: 'yes' }), /TRADING_ENABLED/);
  assert.throws(() => parseApplicationConfiguration({ ...base, MAX_OPEN_POSITIONS: '1.5' }), /MAX_OPEN_POSITIONS/);
  assert.throws(() => parseApplicationConfiguration({ ...base, DAILY_DRAWDOWN_LIMIT_PCT: '101' }), /DAILY_DRAWDOWN_LIMIT_PCT/);
});
