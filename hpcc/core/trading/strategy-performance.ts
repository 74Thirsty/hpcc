import { estimateStrategyPosterior, type PosteriorResult } from './strategy-statistics.ts';
import type { SqlClient } from '../persistence/state-store.ts';

export type PerformanceObservationKind = 'live' | 'paper' | 'replay';
export interface PersistedStrategyOutcome {
  tenantId: string;
  accountId: string;
  outcomeId: string;
  strategyId: string;
  marketRegime: string;
  observationKind: PerformanceObservationKind;
  outcomeBinaryNet: boolean;
}
export interface StrategyOutcomeRepository {
  /** Must atomically enforce uniqueness on tenant/account/outcomeId. */
  record(outcome: PersistedStrategyOutcome): Promise<boolean>;
  list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }): Promise<readonly Pick<PersistedStrategyOutcome, 'strategyId' | 'marketRegime' | 'observationKind' | 'outcomeBinaryNet'>[]>;
}
export interface StrategyPosteriorQuery {
  tenantId: string;
  accountId: string;
  strategyId: string;
  marketRegime?: string;
}

const required = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export class PostgresStrategyOutcomeRepository implements StrategyOutcomeRepository {
  private readonly client: SqlClient;

  constructor(client: SqlClient) {
    if (!client || typeof client.query !== 'function') throw new Error('PostgreSQL SQL client is required');
    this.client = client;
  }

  async record(outcome: PersistedStrategyOutcome): Promise<boolean> {
    const result = await this.client.query(
      `INSERT INTO hpcc_strategy_outcomes (tenant_id, account_id, outcome_id, strategy_id, market_regime, observation_kind, outcome_binary_net)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id, account_id, outcome_id) DO NOTHING
       RETURNING outcome_id AS "outcomeId"`,
      [outcome.tenantId, outcome.accountId, outcome.outcomeId, outcome.strategyId, outcome.marketRegime, outcome.observationKind, outcome.outcomeBinaryNet],
    );
    return result.rows.length === 1;
  }

  async list(input: { tenantId: string; accountId: string; strategyId: string; marketRegime?: string }): Promise<readonly Pick<PersistedStrategyOutcome, 'strategyId' | 'marketRegime' | 'observationKind' | 'outcomeBinaryNet'>[]> {
    const result = await this.client.query(
      `SELECT strategy_id AS "strategyId", market_regime AS "marketRegime", observation_kind AS "observationKind", outcome_binary_net AS "outcomeBinaryNet"
       FROM hpcc_strategy_outcomes
       WHERE tenant_id = $1 AND account_id = $2 AND strategy_id = $3 AND ($4::text IS NULL OR market_regime = $4)
       ORDER BY recorded_at, outcome_id`,
      [input.tenantId, input.accountId, input.strategyId, input.marketRegime ?? null],
    );
    return result.rows as Pick<PersistedStrategyOutcome, 'strategyId' | 'marketRegime' | 'observationKind' | 'outcomeBinaryNet'>[];
  }
}

/** Records completed net outcomes and derives account- and regime-scoped Bayesian performance. */
export class StrategyPerformanceService {
  private readonly repository: StrategyOutcomeRepository;

  constructor(repository: StrategyOutcomeRepository) {
    if (!repository || typeof repository.record !== 'function' || typeof repository.list !== 'function') {
      throw new Error('strategy outcome repository is required');
    }
    this.repository = repository;
  }

  async record(outcome: PersistedStrategyOutcome): Promise<{ recorded: boolean }> {
    if (!outcome || typeof outcome !== 'object' ||
        !required(outcome.tenantId) || !required(outcome.accountId) || !required(outcome.outcomeId) ||
        !required(outcome.strategyId) || !required(outcome.marketRegime)) {
      throw new Error('tenant, account, outcome, strategy and market regime are required');
    }
    if (!['live', 'paper', 'replay'].includes(outcome.observationKind)) throw new Error('unsupported strategy outcome observation kind');
    if (typeof outcome.outcomeBinaryNet !== 'boolean') throw new Error('net outcome must be a boolean');
    return { recorded: await this.repository.record(outcome) };
  }

  async posterior(query: StrategyPosteriorQuery): Promise<PosteriorResult> {
    if (!query || !required(query.tenantId) || !required(query.accountId) || !required(query.strategyId)) {
      throw new Error('tenant, account and strategy are required');
    }
    if (query.marketRegime !== undefined && !required(query.marketRegime)) throw new Error('market regime cannot be empty');
    const outcomes = await this.repository.list(query);
    return estimateStrategyPosterior(outcomes, { strategyId: query.strategyId, regime: query.marketRegime });
  }
}
