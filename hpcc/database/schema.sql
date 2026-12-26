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
