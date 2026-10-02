-- +migrate Up
-- Recovery metadata belongs to Post creation, not to another content store.
-- It outlives deletion of its result until the immutable UUIDv7 deadline.
CREATE TABLE post_creation_command (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    requester_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    command_key UUID NOT NULL CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
    request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    post_id BIGINT,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK (post_id IS NULL OR post_id > 0),
    PRIMARY KEY (network_id, site_id, requester_user_id, command_key),
    FOREIGN KEY (site_id, network_id) REFERENCES sites(id, network_id) ON DELETE CASCADE,
    FOREIGN KEY (post_id, network_id, site_id) REFERENCES post(id, network_id, site_id) ON DELETE SET NULL (post_id)
);
CREATE INDEX post_creation_command_expiry_idx
    ON post_creation_command (network_id, site_id, requester_user_id, expires_at, command_key);
ALTER TABLE post_creation_command ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_creation_command FORCE ROW LEVEL SECURITY;
CREATE POLICY post_creation_command_owner ON post_creation_command
    USING (app_network_matches(network_id) AND app_site_matches(site_id)
        AND requester_user_id = NULLIF(current_setting('app.user_id', true), '')::BIGINT)
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id)
        AND requester_user_id = NULLIF(current_setting('app.user_id', true), '')::BIGINT);
GRANT SELECT, INSERT, DELETE ON post_creation_command TO app_runtime;

-- +migrate Down
DROP TABLE post_creation_command;
