-- +migrate Up
-- Operational admission only. Release rows remain the artifact reference
-- authority; filesystem bytes remain the physical occupancy authority.
CREATE TABLE extension_storage_reservation (
    id UUID PRIMARY KEY,
    storage_identity CHAR(64) NOT NULL CHECK (storage_identity ~ '^[a-f0-9]{64}$'),
    reserved_bytes BIGINT NOT NULL CHECK (reserved_bytes >= 0),
    reserved_entries INTEGER NOT NULL CHECK (reserved_entries >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX extension_storage_reservation_storage_idx ON extension_storage_reservation(storage_identity, id);
ALTER TABLE extension_storage_reservation ENABLE ROW LEVEL SECURITY;
ALTER TABLE extension_storage_reservation FORCE ROW LEVEL SECURITY;
CREATE POLICY extension_storage_reservation_host ON extension_storage_reservation FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
GRANT SELECT, INSERT, DELETE ON extension_storage_reservation TO app_runtime;

-- +migrate Down
DROP TABLE extension_storage_reservation;
