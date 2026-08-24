-- +migrate Up
-- Keep purge intent on the canonical asset row so object deletion can be retried
-- without holding a database connection during storage I/O.
ALTER TABLE assets
    ADD COLUMN purge_started_at TIMESTAMPTZ,
    ADD CONSTRAINT assets_purge_state_valid
        CHECK (purge_started_at IS NULL OR status = 'deleted');

-- +migrate Down
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_purge_state_valid;
ALTER TABLE assets DROP COLUMN IF EXISTS purge_started_at;
