import { createHash } from 'node:crypto';
import type { VwapSignal } from './strategies/vwap-reclaim.ts';

export interface SimulatedAccount { tenantId: string; id: string; buyingPower: number }
export interface AuthorizationDecision { allowed: boolean; decisionId: string }
export interface RiskDecision { allowed: boolean; quantity: number; maxLoss: number; decisionId: string }
export interface SimulatedFill { mode: 'SIMULATED'; orderId: string; price: number; quantity: number }
export interface OpenPosition { id: string; accountId: string; instrument: string; strategyId: string; direction: 'LONG' | 'SHORT'; quantity: number; entry: number; stop: number; target: number; status: 'OPEN' }
export interface LifecycleTransition { from: string | null; to: string; reason: string }
export type LifecycleResult =
  | { status: 'NO_SIGNAL' | 'DENIED'; reason: string; transitions: LifecycleTransition[] }
  | { status: 'POSITION_OPEN'; execution: SimulatedFill; position: OpenPosition; transitions: LifecycleTransition[] };

export interface ExecutionReservationPort {
  reserveExecution(input: { tenantId: string; accountId: string; idempotencyKey: string; assignmentId: string }): Promise<boolean>;
  transitionExecutionReservation(input: { tenantId: string; accountId: string; idempotencyKey: string; from: 'RESERVED' | 'SUBMITTED' | 'FILLED' | 'REJECTED' | 'UNKNOWN'; to: 'RESERVED' | 'SUBMITTED' | 'FILLED' | 'REJECTED' | 'UNKNOWN' }): Promise<boolean>;
}

export interface TradingLifecyclePorts {
  authorize(input: { assignmentId: string; strategyId: string; accountId: string }): Promise<AuthorizationDecision>;
  risk(input: { signal: Extract<VwapSignal, { status: 'SIGNAL' }>; account: SimulatedAccount }): Promise<RiskDecision>;
  reservations: ExecutionReservationPort;
  simulator: { fill(input: { accountId: string; assignmentId: string; idempotencyKey: string; instrument: string; direction: 'LONG' | 'SHORT'; price: number; quantity: number }): Promise<SimulatedFill> };
  /** Optional automated fill-to-position/outcome registration hook. */
  onPositionOpened?(input: { tenantId: string; accountId: string; assignmentId: string; position: OpenPosition }): Promise<void> | void;
}

export function createDeterministicSimulator(): TradingLifecyclePorts['simulator'] {
  return {
    async fill(input) {
      return {
        mode: 'SIMULATED', orderId: `sim:${input.idempotencyKey}`,
        price: input.price, quantity: input.quantity,
      };
    },
  };
}

export function createTradingLifecycle(ports: TradingLifecyclePorts) {
  const processed = new Map<string, LifecycleResult>();
  const inFlight = new Set<string>();
  return {
    async process(input: { assignmentId: string; signal: VwapSignal; account: SimulatedAccount }): Promise<LifecycleResult> {
      if (!input || typeof input.assignmentId !== 'string' || !input.assignmentId.trim() ||
          !input.account || typeof input.account.tenantId !== 'string' || !input.account.tenantId.trim() ||
          typeof input.account.id !== 'string' || !input.account.id.trim() ||
          !Number.isFinite(input.account.buyingPower) || input.account.buyingPower < 0 || !input.signal) {
        throw new Error('invalid trading lifecycle input');
      }
      const transitions: LifecycleTransition[] = [];
      if (input.signal.status === 'NO_SIGNAL') {
        return { status: 'NO_SIGNAL', reason: input.signal.reason, transitions };
      }
      const signal = input.signal;
      transitions.push({ from: null, to: 'DETECTED', reason: signal.strategyId });
      if (!signal.qualified) return { status: 'DENIED', reason: 'signal_not_qualified', transitions };
      const key = JSON.stringify([input.account.tenantId, input.account.id, input.assignmentId, signal.strategyId, signal.instrument, signal.direction]);
      const prior = processed.get(key);
      if (prior || inFlight.has(key)) return { status: 'DENIED', reason: 'duplicate_lifecycle_request', transitions };
      inFlight.add(key);
      try {
        const authorization = await ports.authorize({ assignmentId: input.assignmentId, strategyId: signal.strategyId, accountId: input.account.id });
        if (!authorization.allowed) return { status: 'DENIED', reason: `authorization_denied:${authorization.decisionId}`, transitions };
        transitions.push({ from: 'DETECTED', to: 'AUTHORIZED', reason: authorization.decisionId });
        const risk = await ports.risk({ signal, account: input.account });
        if (!risk.allowed || !Number.isFinite(risk.quantity) || risk.quantity <= 0 || !Number.isFinite(risk.maxLoss) || risk.maxLoss <= 0) {
          return { status: 'DENIED', reason: `risk_denied:${risk.decisionId}`, transitions };
        }
        if (signal.entry * risk.quantity > input.account.buyingPower) {
          return { status: 'DENIED', reason: 'insufficient_buying_power', transitions };
        }
        const idempotencyKey = createHash('sha256').update(key).digest('hex');
        const claimed = await ports.reservations.reserveExecution({
          tenantId: input.account.tenantId, accountId: input.account.id,
          idempotencyKey, assignmentId: input.assignmentId,
        });
        if (!claimed) return { status: 'DENIED', reason: 'duplicate_execution_reservation', transitions };
        transitions.push({ from: 'AUTHORIZED', to: 'RISK_APPROVED', reason: risk.decisionId });
        transitions.push({ from: 'RISK_APPROVED', to: 'EXECUTION_RESERVED', reason: idempotencyKey });
        const execution = await ports.simulator.fill({
          accountId: input.account.id, assignmentId: input.assignmentId, idempotencyKey,
          instrument: signal.instrument, direction: signal.direction, price: signal.entry, quantity: risk.quantity,
        });
        if (execution.mode !== 'SIMULATED' || execution.quantity !== risk.quantity || execution.price !== signal.entry) {
          throw new Error('simulator returned an invalid fill');
        }
        const fillRecorded = await ports.reservations.transitionExecutionReservation({
          tenantId: input.account.tenantId, accountId: input.account.id, idempotencyKey,
          from: 'RESERVED', to: 'FILLED',
        });
        if (!fillRecorded) throw new Error('execution reservation could not transition to FILLED');
        transitions.push({ from: 'EXECUTION_RESERVED', to: 'SIMULATED_FILL', reason: execution.orderId });
        const position: OpenPosition = {
          id: `position:${execution.orderId}`, accountId: input.account.id, instrument: signal.instrument,
          strategyId: signal.strategyId, direction: signal.direction, quantity: execution.quantity,
          entry: execution.price, stop: signal.stop, target: signal.target, status: 'OPEN',
        };
        transitions.push({ from: 'SIMULATED_FILL', to: 'POSITION_OPEN', reason: position.id });
        if (ports.onPositionOpened) {
          await ports.onPositionOpened({
            tenantId: input.account.tenantId,
            accountId: input.account.id,
            assignmentId: input.assignmentId,
            position,
          });
        }
        const result: LifecycleResult = { status: 'POSITION_OPEN', execution, position, transitions };
        processed.set(key, result);
        return result;
      } finally {
        inFlight.delete(key);
      }
    },
  };
}
