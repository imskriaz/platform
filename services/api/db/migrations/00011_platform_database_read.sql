-- +goose Up
-- Platform database visibility is read-only and intentionally narrower than
-- schema ownership. The runtime role receives neither bootstrap membership nor
-- direct access to Goose's metadata table.
INSERT INTO permission_catalog
    (permission_key, name, description, platform_allowed, network_allowed, site_allowed)
VALUES
    ('admin.database.read', 'View database status',
     'View read-only PostgreSQL capacity, migration, object, and RLS status.',
     TRUE, FALSE, FALSE)
ON CONFLICT (permission_key) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    platform_allowed = EXCLUDED.platform_allowed,
    network_allowed = EXCLUDED.network_allowed,
    site_allowed = EXCLUDED.site_allowed;

INSERT INTO platform_role_permission (role_id, permission_key, is_grant)
SELECT role.id, 'admin.database.read', TRUE
FROM platform_role AS role
WHERE role.role_key = 'platform_administrator'
ON CONFLICT (role_id, permission_key) DO UPDATE SET is_grant = TRUE;

-- Goose creates its metadata table outside the application migrations, so the
-- view is created dynamically to keep that external table out of sqlc's schema
-- authority. The SQL is fixed and contains no runtime identifiers or input.
-- +goose StatementBegin
DO $$
BEGIN
    EXECUTE 'CREATE VIEW platform_applied_migration
             WITH (security_barrier = TRUE)
             AS
             SELECT version_id, tstamp AS applied_at
             FROM goose_db_version
             WHERE is_applied = TRUE AND version_id > 0';
    EXECUTE 'REVOKE ALL ON platform_applied_migration FROM PUBLIC';
    EXECUTE 'GRANT SELECT ON platform_applied_migration TO app_runtime';
END
$$;
-- +goose StatementEnd

-- +goose Down
-- Intentionally forward-only. Removing an authorization key or operational
-- evidence view can break deployed administrators during a rolling release.
SELECT 1;
