-- Tabela do historiador do UNS (o Node-RED também cria, de forma idempotente)
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE TABLE IF NOT EXISTS uns_history (
  time        TIMESTAMPTZ      NOT NULL,
  source      TEXT             NOT NULL,
  topic       TEXT             NOT NULL,
  asset       TEXT,
  tag         TEXT,
  value_num   DOUBLE PRECISION,
  value_text  TEXT,
  quality     TEXT,
  unit        TEXT,
  latency_ms  DOUBLE PRECISION,
  payload     JSONB
);
ALTER TABLE uns_history ADD COLUMN IF NOT EXISTS payload JSONB;
SELECT create_hypertable('uns_history', by_range('time'), if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS uns_history_asset_tag_time ON uns_history (asset, tag, time DESC);
CREATE INDEX IF NOT EXISTS uns_history_source_time ON uns_history (source, time DESC);
SELECT add_retention_policy('uns_history', INTERVAL '7 days', if_not_exists => TRUE);
