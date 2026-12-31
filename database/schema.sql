-- HPCC durable tenant-scoped operational state. No credentials or secret material belong here.
CREATE TABLE IF NOT EXISTS hpcc_state (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  namespace text NOT NULL CHECK (length(btrim(namespace)) > 0),
  record_id text NOT NULL CHECK (length(btrim(record_id)) > 0),
  version bigint NOT NULL CHECK (version > 0),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, namespace, record_id)
);

CREATE INDEX IF NOT EXISTS hpcc_state_namespace_updated_idx
  ON hpcc_state (tenant_id, namespace, updated_at DESC);

-- Durable, account-isolated execution claim. A reservation survives restart;
-- ambiguous post-claim outcomes must be reconciled before retrying the key.
CREATE TABLE IF NOT EXISTS hpcc_execution_reservations (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  account_id text NOT NULL CHECK (length(btrim(account_id)) > 0),
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) > 0),
  assignment_id text NOT NULL CHECK (length(btrim(assignment_id)) > 0),
  status text NOT NULL CHECK (status IN ('RESERVED', 'SUBMITTED', 'FILLED', 'REJECTED', 'UNKNOWN')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS hpcc_execution_reservations_account_updated_idx
  ON hpcc_execution_reservations (tenant_id, account_id, updated_at DESC);

-- Completed outcomes are uniquely keyed per tenant/account and feed only that scope's posterior.
CREATE TABLE IF NOT EXISTS hpcc_strategy_outcomes (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  account_id text NOT NULL CHECK (length(btrim(account_id)) > 0),
  outcome_id text NOT NULL CHECK (length(btrim(outcome_id)) > 0),
  strategy_id text NOT NULL CHECK (length(btrim(strategy_id)) > 0),
  market_regime text NOT NULL CHECK (length(btrim(market_regime)) > 0),
  observation_kind text NOT NULL CHECK (observation_kind IN ('live', 'paper', 'replay')),
  outcome_binary_net boolean NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, account_id, outcome_id)
);

CREATE INDEX IF NOT EXISTS hpcc_strategy_outcomes_posterior_idx
  ON hpcc_strategy_outcomes (tenant_id, account_id, strategy_id, market_regime, recorded_at);

-- Append-only tenant-scoped market-event journal for deterministic surveillance replay.
CREATE TABLE IF NOT EXISTS hpcc_surveillance_events (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  event_id text NOT NULL CHECK (length(btrim(event_id)) > 0),
  event_kind text NOT NULL CHECK (length(btrim(event_kind)) > 0),
  instrument text NOT NULL CHECK (length(btrim(instrument)) > 0),
  occurred_at_ms bigint NOT NULL,
  received_at_ms bigint NOT NULL,
  sequence bigint,
  payload jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, event_id),
  CHECK (received_at_ms >= occurred_at_ms)
);

CREATE INDEX IF NOT EXISTS hpcc_surveillance_events_replay_idx
  ON hpcc_surveillance_events (tenant_id, occurred_at_ms, event_id);

-- Durable tenant-scoped strategy alert lifecycle. Alerts remain observation-only.
CREATE TABLE IF NOT EXISTS hpcc_strategy_alerts (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  alert_id text NOT NULL CHECK (length(btrim(alert_id)) > 0),
  strategy_id text NOT NULL CHECK (length(btrim(strategy_id)) > 0),
  instrument text NOT NULL CHECK (length(btrim(instrument)) > 0),
  event_id text NOT NULL CHECK (length(btrim(event_id)) > 0),
  correlation_id text NOT NULL CHECK (length(btrim(correlation_id)) > 0),
  state text NOT NULL CHECK (state IN ('TRIGGERED', 'QUALIFIED', 'DISPATCHED', 'RESOLVED', 'INVALIDATED', 'EXPIRED')),
  detected_at_ms bigint NOT NULL,
  expires_at_ms bigint,
  version bigint NOT NULL CHECK (version > 0),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, alert_id)
);

CREATE INDEX IF NOT EXISTS hpcc_strategy_alerts_state_idx
  ON hpcc_strategy_alerts (tenant_id, state, detected_at_ms, alert_id);

-- Durable simulated order lifecycle. Orders are tenant-scoped, account-idempotent
-- and remain non-live/non-authorizing; account reservations live in hpcc_state.
CREATE TABLE IF NOT EXISTS hpcc_orders (
  tenant_id text NOT NULL CHECK (length(btrim(tenant_id)) > 0),
  order_id text NOT NULL CHECK (length(btrim(order_id)) > 0),
  account_id text NOT NULL CHECK (length(btrim(account_id)) > 0),
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) > 0),
  status text NOT NULL CHECK (status IN (
    'CREATED', 'RESERVED', 'SUBMITTED', 'PARTIALLY_FILLED', 'FILLED',
    'CANCEL_PENDING', 'CANCELLED', 'REJECTED', 'UNKNOWN', 'EXPIRED'
  )),
  updated_at_ms bigint NOT NULL,
  version bigint NOT NULL CHECK (version > 0),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, order_id),
  UNIQUE (tenant_id, account_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS hpcc_orders_open_idx
  ON hpcc_orders (tenant_id, status, updated_at_ms, order_id);
