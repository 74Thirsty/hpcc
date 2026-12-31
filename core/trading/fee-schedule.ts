import type { AssetClass, AssetDefinition, AssetRegistry, BrokerIndex } from '../resources/index.ts';
import { estimateExecutionCosts, type CostEstimate, type ExecutionCostInput } from './cost-model.ts';

export interface VerifiedFeeSchedule {
  scheduleId: string;
  brokerId: string;
  assetClass: AssetClass;
  instrument?: string;
  spread: number;
  slippageBps: number;
  feePerShare?: number;
  feeRate?: number;
  feeFlat: number;
  verified: true;
  source: string;
  version: number;
  effectiveFrom?: number;
  expiresAt?: number;
}

export interface VerifiedFeeScheduleFilter {
  brokerId?: string;
  assetClass?: AssetClass;
  instrument?: string;
}

export type FeeScheduleLookup =
  | { ok: true; schedule: VerifiedFeeSchedule }
  | { ok: false; reason: 'fee_schedule_missing' | 'fee_schedule_expired' | 'fee_schedule_not_effective' | 'fee_schedule_ambiguous' };

export interface VerifiedExecutionCostRequest {
  feeSchedules: VerifiedFeeScheduleRegistry | readonly VerifiedFeeSchedule[];
  brokers?: BrokerIndex;
  assets?: AssetRegistry;
  brokerId: string;
  instrument: string;
  assetClass?: AssetClass;
  entry: number;
  stop: number;
  quantity: number;
  now: number;
  spread?: number;
  bidDepth?: number | null;
  askDepth?: number | null;
}

export type VerifiedExecutionCostResult =
  | {
      ok: true;
      cost: Extract<CostEstimate, { ok: true }>;
      costInput: ExecutionCostInput;
      scheduleId: string;
      scheduleVersion: number;
      source: string;
      brokerId: string;
      assetId: string;
      assetClass: 'equity' | 'crypto';
    }
  | { ok: false; reason: string };

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const nonNegativeFinite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const positiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const ASSET_CLASSES = new Set<AssetClass>([
  'equities', 'etfs', 'options', 'cryptocurrency', 'foreign-exchange',
  'futures', 'commodities', 'fixed-income', 'market-indices',
]);

function normalizedAssetClass(assetClass: AssetClass): 'equity' | 'crypto' | null {
  if (assetClass === 'equities' || assetClass === 'etfs') return 'equity';
  if (assetClass === 'cryptocurrency') return 'crypto';
  return null;
}

function validateSchedule(schedule: VerifiedFeeSchedule): void {
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) {
    throw new Error('verified fee schedule is required');
  }
  if (!nonEmpty(schedule.scheduleId)) throw new Error('fee schedule id is required');
  if (!nonEmpty(schedule.brokerId)) throw new Error('fee schedule broker id is required');
  if (!ASSET_CLASSES.has(schedule.assetClass)) throw new Error('fee schedule asset class is invalid');
  if (schedule.instrument !== undefined && !nonEmpty(schedule.instrument)) {
    throw new Error('fee schedule instrument is invalid');
  }
  if (schedule.verified !== true) throw new Error('fee schedule must be verified');
  if (!nonEmpty(schedule.source)) throw new Error('fee schedule source is required');
  if (!positiveInteger(schedule.version)) throw new Error('fee schedule version must be a positive integer');
  if (!nonNegativeFinite(schedule.spread)) throw new Error('fee schedule spread is invalid');
  if (!nonNegativeFinite(schedule.slippageBps)) throw new Error('fee schedule slippage is invalid');
  if (!nonNegativeFinite(schedule.feeFlat)) throw new Error('fee schedule fee flat is invalid');
  const normalized = normalizedAssetClass(schedule.assetClass);
  if (normalized === 'equity') {
    if (!nonNegativeFinite(schedule.feePerShare)) throw new Error('fee schedule fee per share is required for equities');
  } else if (normalized === 'crypto') {
    if (!nonNegativeFinite(schedule.feeRate)) throw new Error('fee schedule fee rate is required for crypto');
  } else if (schedule.feePerShare !== undefined && !nonNegativeFinite(schedule.feePerShare)) {
    throw new Error('fee schedule fee per share is invalid');
  } else if (schedule.feeRate !== undefined && !nonNegativeFinite(schedule.feeRate)) {
    throw new Error('fee schedule fee rate is invalid');
  }
  if (schedule.effectiveFrom !== undefined && !nonNegativeFinite(schedule.effectiveFrom)) {
    throw new Error('fee schedule effective timestamp is invalid');
  }
  if (schedule.expiresAt !== undefined && !nonNegativeFinite(schedule.expiresAt)) {
    throw new Error('fee schedule expiry timestamp is invalid');
  }
  if (schedule.effectiveFrom !== undefined && schedule.expiresAt !== undefined && schedule.expiresAt <= schedule.effectiveFrom) {
    throw new Error('fee schedule effective and expiry window is invalid');
  }
}

function cloneSchedule(schedule: VerifiedFeeSchedule): VerifiedFeeSchedule {
  return { ...schedule };
}

function scheduleKey(schedule: Pick<VerifiedFeeSchedule, 'brokerId' | 'assetClass' | 'instrument'>): string {
  return `${schedule.brokerId}\0${schedule.assetClass}\0${schedule.instrument ?? '*'}`;
}

/** Explicit, versioned schedule registry. Only verified records with provenance can enter. */
export class VerifiedFeeScheduleRegistry {
  private readonly schedules = new Map<string, VerifiedFeeSchedule>();

  constructor(initial: readonly VerifiedFeeSchedule[] = []) {
    if (!Array.isArray(initial)) throw new Error('verified fee schedules must be an array');
    for (const schedule of initial) this.insert(schedule);
  }

  private insert(schedule: VerifiedFeeSchedule): void {
    validateSchedule(schedule);
    const key = scheduleKey(schedule);
    if (this.schedules.has(key)) throw new Error(`duplicate fee schedule for ${schedule.brokerId}:${schedule.assetClass}:${schedule.instrument ?? '*'}`);
    for (const existing of this.schedules.values()) {
      if (existing.scheduleId === schedule.scheduleId) {
        throw new Error(`duplicate fee schedule id: ${schedule.scheduleId}`);
      }
    }
    this.schedules.set(key, cloneSchedule(schedule));
  }

  upsert(schedule: VerifiedFeeSchedule): void {
    validateSchedule(schedule);
    const key = scheduleKey(schedule);
    const existing = this.schedules.get(key);
    if (existing && schedule.version <= existing.version) {
      throw new Error(`fee schedule version must increase: ${schedule.scheduleId}`);
    }
    for (const candidate of this.schedules.values()) {
      if (candidate.scheduleId === schedule.scheduleId && scheduleKey(candidate) !== key) {
        throw new Error(`fee schedule id is already bound to another scope: ${schedule.scheduleId}`);
      }
    }
    this.schedules.set(key, cloneSchedule(schedule));
  }

  get(scheduleId: string): VerifiedFeeSchedule | null {
    if (!nonEmpty(scheduleId)) throw new Error('fee schedule id is required');
    const match = [...this.schedules.values()].find((schedule) => schedule.scheduleId === scheduleId);
    return match ? cloneSchedule(match) : null;
  }

  list(filter: VerifiedFeeScheduleFilter = {}): VerifiedFeeSchedule[] {
    if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new Error('fee schedule filter is invalid');
    if (filter.brokerId !== undefined && !nonEmpty(filter.brokerId)) throw new Error('fee schedule broker filter is invalid');
    if (filter.assetClass !== undefined && !ASSET_CLASSES.has(filter.assetClass)) throw new Error('fee schedule asset filter is invalid');
    if (filter.instrument !== undefined && !nonEmpty(filter.instrument)) throw new Error('fee schedule instrument filter is invalid');
    return [...this.schedules.values()]
      .filter((schedule) => filter.brokerId === undefined || schedule.brokerId === filter.brokerId)
      .filter((schedule) => filter.assetClass === undefined || schedule.assetClass === filter.assetClass)
      .filter((schedule) => filter.instrument === undefined || schedule.instrument === filter.instrument)
      .sort((left, right) => left.brokerId.localeCompare(right.brokerId) ||
        left.assetClass.localeCompare(right.assetClass) ||
        (left.instrument ?? '').localeCompare(right.instrument ?? '') ||
        right.version - left.version)
      .map(cloneSchedule);
  }

  resolve(input: {
    brokerId: string;
    instrument: string;
    assetClass?: AssetClass;
    now: number;
  }): FeeScheduleLookup {
    if (!nonEmpty(input.brokerId) || !nonEmpty(input.instrument)) {
      return { ok: false, reason: 'fee_schedule_missing' };
    }
    if (!Number.isFinite(input.now)) return { ok: false, reason: 'fee_schedule_not_effective' };
    const candidates = [...this.schedules.values()]
      .filter((schedule) => schedule.brokerId === input.brokerId)
      .filter((schedule) => schedule.instrument === undefined || schedule.instrument === input.instrument)
      .filter((schedule) => input.assetClass === undefined || schedule.assetClass === input.assetClass)
      .sort((left, right) => {
        const leftExact = left.instrument === input.instrument ? 0 : 1;
        const rightExact = right.instrument === input.instrument ? 0 : 1;
        if (leftExact !== rightExact) return leftExact - rightExact;
        return right.version - left.version;
      });
    if (candidates.length === 0) return { ok: false, reason: 'fee_schedule_missing' };
    const selected = candidates[0]!;
    if (candidates.length > 1 && candidates[1]!.version === selected.version &&
        (candidates[1]!.instrument === selected.instrument)) {
      return { ok: false, reason: 'fee_schedule_ambiguous' };
    }
    if (selected.effectiveFrom !== undefined && input.now < selected.effectiveFrom) {
      return { ok: false, reason: 'fee_schedule_not_effective' };
    }
    if (selected.expiresAt !== undefined && input.now > selected.expiresAt) {
      return { ok: false, reason: 'fee_schedule_expired' };
    }
    return { ok: true, schedule: cloneSchedule(selected) };
  }
}

function findAsset(assets: AssetRegistry, instrument: string): AssetDefinition | null {
  const direct = assets.get(instrument);
  if (direct) return direct;
  return assets.list().find((asset) => Object.values(asset.identifiers).includes(instrument)) ?? null;
}

/** Resolve costs only from a verified broker/asset schedule; never trusts caller fee assumptions. */
export function resolveVerifiedExecutionCosts(request: VerifiedExecutionCostRequest): VerifiedExecutionCostResult {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return { ok: false, reason: 'invalid_cost_inputs' };
  }
  if (!Number.isFinite(request.entry) || request.entry <= 0 ||
      !Number.isFinite(request.stop) || request.stop <= 0 ||
      !Number.isFinite(request.quantity) || request.quantity <= 0) {
    return { ok: false, reason: 'invalid_cost_inputs' };
  }
  if (!nonEmpty(request.brokerId) || !nonEmpty(request.instrument)) {
    return { ok: false, reason: 'fee_schedule_missing' };
  }
  if (!request.brokers) return { ok: false, reason: 'broker_not_found' };
  const broker = request.brokers.get(request.brokerId);
  if (!broker) return { ok: false, reason: 'broker_not_found' };
  if (broker.status === 'DISABLED') return { ok: false, reason: 'broker_disabled' };
  if (broker.status !== 'VERIFIED_TEST' && broker.status !== 'VERIFIED_PRODUCTION') {
    return { ok: false, reason: 'broker_unverified' };
  }
  if (!request.assets) return { ok: false, reason: 'asset_not_registered' };
  const asset = findAsset(request.assets, request.instrument);
  if (!asset) return { ok: false, reason: 'asset_not_registered' };
  if (asset.brokerIds.length > 0 && !asset.brokerIds.includes(request.brokerId)) {
    return { ok: false, reason: 'broker_asset_mismatch' };
  }
  if (request.assetClass !== undefined && request.assetClass !== asset.assetClass) {
    return { ok: false, reason: 'asset_class_mismatch' };
  }
  const registry = request.feeSchedules instanceof VerifiedFeeScheduleRegistry
    ? request.feeSchedules
    : new VerifiedFeeScheduleRegistry(request.feeSchedules);
  const lookup = registry.resolve({
    brokerId: request.brokerId,
    instrument: request.instrument,
    ...(request.assetClass === undefined ? {} : { assetClass: request.assetClass }),
    ...(asset === null ? {} : { assetClass: asset.assetClass }),
    now: request.now,
  });
  if (!lookup.ok) return { ok: false, reason: lookup.reason };
  const schedule = lookup.schedule;
  const costAssetClass = normalizedAssetClass(schedule.assetClass);
  if (costAssetClass === null) return { ok: false, reason: 'unsupported_asset_class' };
  const spread = request.spread ?? schedule.spread;
  if (!nonNegativeFinite(spread)) return { ok: false, reason: 'invalid_cost_assumptions' };
  const costInput: ExecutionCostInput = {
    assetClass: costAssetClass,
    entry: request.entry,
    stop: request.stop,
    quantity: request.quantity,
    spread,
    slippageBps: schedule.slippageBps,
    feeFlat: schedule.feeFlat,
    feeScheduleVerified: true,
    ...(costAssetClass === 'equity'
      ? { feePerShare: schedule.feePerShare }
      : { feeRate: schedule.feeRate, feeRateVerified: true }),
    ...(request.bidDepth === undefined ? {} : { bidDepth: request.bidDepth }),
    ...(request.askDepth === undefined ? {} : { askDepth: request.askDepth }),
  };
  const cost = estimateExecutionCosts(costInput);
  if (!cost.ok) return { ok: false, reason: cost.reason };
  return {
    ok: true,
    cost,
    costInput,
    scheduleId: schedule.scheduleId,
    scheduleVersion: schedule.version,
    source: schedule.source,
    brokerId: schedule.brokerId,
    assetId: asset.id,
    assetClass: costAssetClass,
  };
}
