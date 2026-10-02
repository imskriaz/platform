-- +migrate Up
-- One durable receipt per authenticated Plugin application command. The row is
-- an idempotency authority; Plugin records and Tasks remain their own typed
-- effect authorities and must use the same command identity.
CREATE TABLE plugin_operation_command (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    requester_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_key TEXT NOT NULL CHECK (owner_key ~ '^[a-z][a-z0-9_-]{0,63}$'),
    owner_version TEXT NOT NULL CHECK (owner_version ~ '^[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$'),
    operation_key TEXT NOT NULL CHECK (operation_key ~ '^[a-z][a-z0-9_-]{0,63}\\.[a-z][a-z0-9_-]{0,63}$'),
    activation_generation NUMERIC(20,0) NOT NULL CHECK (activation_generation > 0),
    command_key UUID NOT NULL CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
    request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed')),
    result JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK ((status = 'pending' AND result IS NULL AND completed_at IS NULL)
        OR (status = 'completed' AND result IS NOT NULL AND completed_at IS NOT NULL)),
    CHECK (result IS NULL OR pg_column_size(result) <= 65536),
    PRIMARY KEY (network_id, site_id, requester_user_id, owner_key, operation_key, command_key),
    FOREIGN KEY (site_id, network_id) REFERENCES sites(id, network_id) ON DELETE CASCADE
);
CREATE INDEX plugin_operation_command_expiry_idx
    ON plugin_operation_command (network_id, site_id, requester_user_id, expires_at, command_key);
ALTER TABLE plugin_operation_command ENABLE ROW LEVEL SECURITY;
ALTER TABLE plugin_operation_command FORCE ROW LEVEL SECURITY;
CREATE POLICY plugin_operation_command_owner ON plugin_operation_command
    USING (app_network_matches(network_id) AND app_site_matches(site_id)
        AND requester_user_id = NULLIF(current_setting('app.user_id', true), '')::BIGINT)
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id)
        AND requester_user_id = NULLIF(current_setting('app.user_id', true), '')::BIGINT);
GRANT SELECT, INSERT, UPDATE, DELETE ON plugin_operation_command TO app_runtime;

-- +migrate Down
DROP INDEX plugin_operation_command_expiry_idx;
DROP TABLE plugin_operation_command;
