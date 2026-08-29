-- +migrate Up
-- One bounded orchestration queue for all background work. Domain tables (for
-- example notifications) remain the source of business truth; this table only
-- schedules and leases handlers.
CREATE OR REPLACE FUNCTION app_is_task_worker()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('app.task_worker', true), ''), 'false') = 'true'
$$;

CREATE OR REPLACE FUNCTION app_is_task_producer()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('app.task_producer', true), ''), 'false') = 'true'
$$;

CREATE TABLE background_tasks (
    id BIGSERIAL PRIMARY KEY,
    task_type TEXT NOT NULL CHECK (task_type ~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$' AND length(task_type) <= 120),
    queue_key TEXT NOT NULL DEFAULT 'default' CHECK (queue_key ~ '^[a-z][a-z0-9_-]{0,47}$'),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 65536),
    network_id BIGINT,
    site_id BIGINT,
    priority SMALLINT NOT NULL DEFAULT 5 CHECK (priority BETWEEN 1 AND 10),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 20),
    max_attempts SMALLINT NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lease_token UUID,
    lease_expires_at TIMESTAMPTZ,
    deduplication_key TEXT CHECK (deduplication_key IS NULL OR deduplication_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$'),
    last_error_code TEXT CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z][a-z0-9_.-]{0,79}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT background_tasks_site_scope_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites (network_id, id) ON DELETE CASCADE,
    CONSTRAINT background_tasks_scope_check CHECK (site_id IS NULL OR network_id IS NOT NULL),
    CONSTRAINT background_tasks_lease_check CHECK (
        (status = 'running' AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
        OR (status <> 'running' AND lease_token IS NULL AND lease_expires_at IS NULL)
    ),
    CONSTRAINT background_tasks_completed_check CHECK (
        (status = 'completed' AND completed_at IS NOT NULL)
        OR (status <> 'completed')
    )
);
CREATE INDEX background_tasks_claim_idx
    ON background_tasks (queue_key, priority DESC, available_at, id)
    WHERE status = 'pending';
CREATE INDEX background_tasks_lease_idx
    ON background_tasks (queue_key, lease_expires_at)
    WHERE status = 'running';
CREATE INDEX background_tasks_log_idx ON background_tasks (task_type, created_at DESC);
CREATE UNIQUE INDEX background_tasks_active_dedup_idx
    ON background_tasks (deduplication_key)
    WHERE deduplication_key IS NOT NULL;

CREATE TABLE background_task_attempts (
    id BIGSERIAL PRIMARY KEY,
    task_id BIGINT NOT NULL REFERENCES background_tasks(id) ON DELETE CASCADE,
    attempt_number SMALLINT NOT NULL CHECK (attempt_number BETWEEN 1 AND 20),
    outcome TEXT NOT NULL CHECK (outcome IN ('completed', 'retry', 'failed')),
    error_code TEXT CHECK (error_code IS NULL OR error_code ~ '^[a-z][a-z0-9_.-]{0,79}$'),
    duration_ms INTEGER NOT NULL CHECK (duration_ms BETWEEN 0 AND 600000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (task_id, attempt_number)
);
CREATE INDEX background_task_attempts_task_idx ON background_task_attempts (task_id, id DESC);

CREATE OR REPLACE FUNCTION touch_background_task_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;
CREATE TRIGGER background_tasks_updated_at BEFORE UPDATE ON background_tasks
    FOR EACH ROW EXECUTE FUNCTION touch_background_task_updated_at();

CREATE OR REPLACE FUNCTION notify_background_task_ready()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'pending' THEN PERFORM pg_notify('platform_tasks', NEW.queue_key); END IF;
    RETURN NEW;
END; $$;
CREATE TRIGGER background_tasks_ready AFTER INSERT OR UPDATE OF status, available_at ON background_tasks
    FOR EACH ROW EXECUTE FUNCTION notify_background_task_ready();

ALTER TABLE background_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY background_tasks_worker_access ON background_tasks FOR ALL
    USING (app_is_task_worker()) WITH CHECK (app_is_task_worker());
CREATE POLICY background_tasks_admin_read ON background_tasks FOR SELECT
    USING (app_is_platform_admin() OR (network_id IS NOT NULL AND app_network_matches(network_id)));
CREATE POLICY background_tasks_producer_insert ON background_tasks FOR INSERT
    WITH CHECK (app_is_task_producer() AND (network_id IS NULL OR app_network_matches(network_id)));

ALTER TABLE background_task_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_task_attempts FORCE ROW LEVEL SECURITY;
CREATE POLICY background_task_attempts_worker_access ON background_task_attempts FOR ALL
    USING (app_is_task_worker()) WITH CHECK (app_is_task_worker());
CREATE POLICY background_task_attempts_admin_read ON background_task_attempts FOR SELECT
    USING (app_is_platform_admin() OR EXISTS (
        SELECT 1 FROM background_tasks task
        WHERE task.id = background_task_attempts.task_id
          AND task.network_id IS NOT NULL AND app_network_matches(task.network_id)
    ));

GRANT SELECT, INSERT, UPDATE ON background_tasks TO app_runtime;
GRANT USAGE, SELECT ON SEQUENCE background_tasks_id_seq TO app_runtime;
GRANT SELECT, INSERT ON background_task_attempts TO app_runtime;
GRANT USAGE, SELECT ON SEQUENCE background_task_attempts_id_seq TO app_runtime;

-- +migrate Down
DROP TABLE background_task_attempts;
DROP TABLE background_tasks;
DROP FUNCTION notify_background_task_ready();
DROP FUNCTION touch_background_task_updated_at();
DROP FUNCTION app_is_task_worker();
DROP FUNCTION app_is_task_producer();
