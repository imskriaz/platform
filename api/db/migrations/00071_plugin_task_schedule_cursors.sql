-- +migrate Up
-- Durable scheduler progress. A cursor is only a resume hint; queue
-- deduplication remains the effect authority after a crash.
CREATE TABLE plugin_task_schedule_cursors (
    owner_key TEXT NOT NULL CHECK (owner_key ~ '^[a-z][a-z0-9_-]{0,63}$'),
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    task_index SMALLINT NOT NULL DEFAULT 0 CHECK (task_index BETWEEN 0 AND 16),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (owner_key, network_id, site_id),
    FOREIGN KEY (network_id, site_id) REFERENCES sites(network_id, id) ON DELETE CASCADE
);
ALTER TABLE plugin_task_schedule_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE plugin_task_schedule_cursors FORCE ROW LEVEL SECURITY;
CREATE POLICY plugin_task_schedule_cursors_worker ON plugin_task_schedule_cursors FOR ALL
  USING (app_is_task_worker()) WITH CHECK (app_is_task_worker());
GRANT SELECT, INSERT, UPDATE, DELETE ON plugin_task_schedule_cursors TO app_runtime;
CREATE INDEX plugin_task_schedule_cursors_updated_idx ON plugin_task_schedule_cursors (updated_at);

-- +migrate Down
DROP INDEX plugin_task_schedule_cursors_updated_idx;
DROP TABLE plugin_task_schedule_cursors;
