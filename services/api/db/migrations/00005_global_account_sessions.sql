-- +goose Up
DROP INDEX IF EXISTS auth_session_scope_active_idx;

ALTER TABLE auth_session DROP CONSTRAINT auth_session_scope_check;

UPDATE auth_session
SET scope_type = 'account', network_id = NULL, site_id = NULL;

ALTER TABLE auth_session
    ALTER COLUMN scope_type SET DEFAULT 'account',
    ADD CONSTRAINT auth_session_scope_check CHECK (
        scope_type = 'account' AND network_id IS NULL AND site_id IS NULL
    );

-- +goose Down
DELETE FROM auth_session WHERE scope_type = 'account';

ALTER TABLE auth_session
    DROP CONSTRAINT auth_session_scope_check,
    ALTER COLUMN scope_type SET DEFAULT 'network',
    ADD CONSTRAINT auth_session_scope_check CHECK (
        (scope_type = 'platform' AND network_id IS NULL AND site_id IS NULL) OR
        (scope_type = 'network' AND network_id IS NOT NULL AND site_id IS NULL) OR
        (scope_type = 'site' AND network_id IS NOT NULL AND site_id IS NOT NULL)
    );

CREATE INDEX auth_session_scope_active_idx
    ON auth_session (network_id, site_id, expires_at DESC) WHERE is_revoked = FALSE;
