import type { McpAdapter, McpCallResult } from '../mcp/adapter.ts';
import type { OrderExecutionAdapter, OrderExecutionUpdate, TradingOrderRecord } from '../../core/trading/order-lifecycle.ts';

export interface BrokerageToolMap {
  accounts: string;
  portfolio: string;
  positions: string;
  orders: string;
  transactions: string;
  preview: string;
  submit: string;
  cancel: string;
  replace?: string;
  fees?: string;
}

const REQUIRED_TOOL_KEYS = ['accounts', 'portfolio', 'positions', 'orders', 'transactions', 'preview', 'submit', 'cancel'] as const;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export const DEFAULT_BROKERAGE_TOOL_MAP: BrokerageToolMap = Object.freeze({
  accounts: 'get_accounts', portfolio: 'get_portfolio', positions: 'get_equity_positions', orders: 'get_equity_orders',
  transactions: 'get_pnl_trade_history', preview: 'review_equity_order', submit: 'place_equity_order', cancel: 'cancel_equity_order',
});

export function parseBrokerageToolMap(value: unknown): BrokerageToolMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('brokerage tool map must be an object');
  const input = value as Record<string, unknown>;
  for (const key of REQUIRED_TOOL_KEYS) if (!nonEmpty(input[key])) throw new Error(`brokerage tool map requires ${key}`);
  for (const key of ['replace', 'fees']) if (input[key] !== undefined && !nonEmpty(input[key])) throw new Error(`brokerage tool map ${key} must be non-empty`);
  return {
    accounts: input.accounts as string, portfolio: input.portfolio as string, positions: input.positions as string,
    orders: input.orders as string, transactions: input.transactions as string, preview: input.preview as string,
    submit: input.submit as string, cancel: input.cancel as string,
    ...(input.replace === undefined ? {} : { replace: input.replace as string }),
    ...(input.fees === undefined ? {} : { fees: input.fees as string }),
  };
}

export interface BrokerageReadSnapshot {
  accounts: unknown;
  portfolio: unknown;
  positions: unknown;
  orders: unknown;
  transactions: unknown;
  retrievedAt: number;
}

export interface BrokerageMcpAdapterOptions {
  mcp: McpAdapter;
  serverId: string;
  tools: BrokerageToolMap;
  authorize: (capability: string) => Promise<{ decisionId: string; capability: string; allowed: boolean }>;
  clock?: () => number;
}

function content(result: McpCallResult): unknown {
  if (result.status !== 'OK') throw new Error(result.error ?? 'brokerage_mcp_call_failed');
  return result.content;
}

export interface BrokerageMcpAdapter extends OrderExecutionAdapter {
  readonly kind: 'brokerage-mcp';
  readSnapshot(accountId?: string): Promise<BrokerageReadSnapshot>;
  preview(order: TradingOrderRecord): Promise<unknown>;
  fees(input: Record<string, unknown>): Promise<unknown>;
}

export function createBrokerageMcpAdapter(options: BrokerageMcpAdapterOptions): BrokerageMcpAdapter {
  if (!options?.mcp || !options.serverId.trim()) throw new Error('brokerage mcp adapter requires server and MCP client');
  const clock = options.clock ?? (() => Date.now());
  async function call(toolName: string, args: Record<string, unknown>, capability: string): Promise<unknown> {
    const authorization = await options.authorize(capability);
    return content(await options.mcp.call({ authorization, serverId: options.serverId, toolName, arguments: args }));
  }
  return {
    kind: 'brokerage-mcp',
    async readSnapshot(accountId) {
      const args = accountId ? { account_id: accountId } : {};
      const [accounts, portfolio, positions, orders, transactions] = await Promise.all([
        call(options.tools.accounts, args, 'brokerage:account:read'),
        call(options.tools.portfolio, args, 'brokerage:portfolio:read'),
        call(options.tools.positions, args, 'brokerage:positions:read'),
        call(options.tools.orders, { ...args, state: 'all' }, 'brokerage:orders:read'),
        call(options.tools.transactions, args, 'brokerage:transactions:read'),
      ]);
      return { accounts, portfolio, positions, orders, transactions, retrievedAt: clock() };
    },
    async preview(order) {
      return call(options.tools.preview, { order: structuredClone(order) }, 'brokerage:order:preview');
    },
    async submit(order) {
      const result = await call(options.tools.submit, { order: structuredClone(order), execution_mode: 'controlled-sandbox' }, 'brokerage:order:submit');
      if (!result || typeof result !== 'object') return { status: 'REJECTED', reason: 'brokerage_invalid_submit_response', at: clock() };
      const item = result as { status?: OrderExecutionUpdate['status']; brokerOrderId?: string; reason?: string; fills?: OrderExecutionUpdate['fills'] };
      return { status: item.status ?? 'UNKNOWN', ...(item.brokerOrderId ? { brokerOrderId: item.brokerOrderId } : {}), ...(item.reason ? { reason: item.reason } : {}), ...(item.fills ? { fills: item.fills } : {}), at: clock() };
    },
    async cancel(order, reason) {
      const result = await call(options.tools.cancel, { order: structuredClone(order), reason }, 'brokerage:order:cancel');
      const item = result && typeof result === 'object' ? result as { status?: OrderExecutionUpdate['status']; reason?: string } : {};
      return { status: item.status ?? 'UNKNOWN', ...(item.reason ? { reason: item.reason } : {}), at: clock() };
    },
    async reconcile(order) {
      const result = await call(options.tools.orders, { order_id: order.brokerOrderId ?? order.orderId, state: 'single' }, 'brokerage:orders:read');
      const item = result && typeof result === 'object' ? result as { status?: OrderExecutionUpdate['status']; reason?: string; fills?: OrderExecutionUpdate['fills'] } : {};
      return { status: item.status ?? 'UNKNOWN', ...(item.reason ? { reason: item.reason } : {}), ...(item.fills ? { fills: item.fills } : {}), at: clock() };
    },
    async fees(input) { if (!options.tools.fees) throw new Error('brokerage fee tool is not configured'); return call(options.tools.fees, input, 'brokerage:fees:read'); },
  };
}
