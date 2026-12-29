import type { RuntimeStateStore } from './runtime.ts';

export interface BrokerageEquitySnapshot {
  equity: number;
  realizedPnl: number;
  unrealizedPnl: number;
  fees: number;
  externalCapitalTransfer: number;
  asOf: number;
}

export interface DailyDrawdownState {
  rolloverKey: string;
  baselineEquity: number;
  lastEquity: number;
  realizedPnl: number;
  unrealizedPnl: number;
  fees: number;
  externalCapitalTransfer: number;
  updatedAt: number;
}

export interface DailyDrawdownStatus {
  limitPct: number;
  baselineEquity: number | null;
  currentEquity: number | null;
  drawdownAmount: number;
  drawdownPct: number;
  riskIncreaseAllowed: boolean;
  rolloverKey: string | null;
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function rolloverKey(now: number, rollover: string): string {
  const [hour, minute] = rollover.split(':').map(Number);
  const date = new Date(now);
  const rolloverAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, minute);
  const effective = now < rolloverAt ? new Date(rolloverAt - 86_400_000) : new Date(rolloverAt);
  return effective.toISOString().slice(0, 10);
}

export class DailyDrawdownController {
  private state: DailyDrawdownState | null = null;
  private readonly namespace = 'daily-drawdown';
  private readonly tenantId: string;
  private readonly limitPct: number;
  private readonly rollover: string;
  private readonly store?: RuntimeStateStore;

  constructor(
    tenantId: string,
    limitPct: number,
    rollover: string,
    store?: RuntimeStateStore,
  ) {
    this.tenantId = tenantId;
    this.limitPct = limitPct;
    this.rollover = rollover;
    this.store = store;
    if (!tenantId.trim()) throw new Error('daily drawdown tenant is required');
    if (!finite(limitPct) || limitPct < 0 || limitPct > 100) throw new Error('daily drawdown limit must be between 0 and 100');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rollover)) throw new Error('daily drawdown rollover must use HH:MM in UTC');
  }

  async recover(): Promise<void> {
    if (!this.store) return;
    const record = await Promise.resolve(this.store as RuntimeStateStore & { get?: Function });
    const loaded = typeof record.get === 'function' ? record.get(this.tenantId, this.namespace, 'portfolio') : null;
    if (loaded) this.state = structuredClone(loaded.payload as DailyDrawdownState);
  }

  async refresh(snapshot: BrokerageEquitySnapshot): Promise<DailyDrawdownStatus> {
    this.validate(snapshot);
    const key = rolloverKey(snapshot.asOf, this.rollover);
    if (!this.state || this.state.rolloverKey !== key) {
      this.state = { rolloverKey: key, baselineEquity: snapshot.equity, lastEquity: snapshot.equity,
        realizedPnl: snapshot.realizedPnl, unrealizedPnl: snapshot.unrealizedPnl, fees: snapshot.fees,
        externalCapitalTransfer: snapshot.externalCapitalTransfer, updatedAt: snapshot.asOf };
    } else {
      this.state = { ...this.state, lastEquity: snapshot.equity, realizedPnl: snapshot.realizedPnl,
        unrealizedPnl: snapshot.unrealizedPnl, fees: snapshot.fees,
        externalCapitalTransfer: snapshot.externalCapitalTransfer, updatedAt: snapshot.asOf };
    }
    await this.persist();
    return this.status();
  }

  status(): DailyDrawdownStatus {
    if (!this.state) return { limitPct: this.limitPct, baselineEquity: null, currentEquity: null, drawdownAmount: 0, drawdownPct: 0, riskIncreaseAllowed: true, rolloverKey: null };
    const drawdownAmount = Math.max(0, this.state.baselineEquity - this.state.lastEquity + this.state.externalCapitalTransfer);
    const drawdownPct = this.state.baselineEquity > 0 ? (drawdownAmount / this.state.baselineEquity) * 100 : 0;
    return { limitPct: this.limitPct, baselineEquity: this.state.baselineEquity, currentEquity: this.state.lastEquity,
      drawdownAmount, drawdownPct, riskIncreaseAllowed: this.limitPct === 0 || drawdownPct < this.limitPct, rolloverKey: this.state.rolloverKey };
  }

  assertRiskIncreaseAllowed(): void {
    const status = this.status();
    if (!status.riskIncreaseAllowed) throw new Error('DAILY_DRAWDOWN_LIMIT_PCT reached; risk-increasing exposure is blocked');
  }

  private async persist(): Promise<void> {
    if (!this.store || !this.state) return;
    const current = (this.store as RuntimeStateStore & { get?: Function }).get?.(this.tenantId, this.namespace, 'portfolio');
    await this.store.save({ tenantId: this.tenantId, namespace: this.namespace, id: 'portfolio', payload: this.state }, current?.version ?? null);
  }

  private validate(snapshot: BrokerageEquitySnapshot): void {
    if (!snapshot || !finite(snapshot.equity) || snapshot.equity < 0 || !finite(snapshot.realizedPnl) ||
      !finite(snapshot.unrealizedPnl) || !finite(snapshot.fees) || snapshot.fees < 0 ||
      !finite(snapshot.externalCapitalTransfer) || !finite(snapshot.asOf)) throw new Error('invalid brokerage equity snapshot');
  }
}
