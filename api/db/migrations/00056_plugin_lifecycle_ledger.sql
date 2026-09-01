-- +migrate Up
-- Global release-level authority for trusted compiled Plugin lifecycle state.

CREATE TABLE compiled_plugin_lifecycle (
    plugin_key VARCHAR(64) PRIMARY KEY
        CHECK (plugin_key ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'),
    installed_version VARCHAR(50) NOT NULL
        CHECK (installed_version ~ '^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$'),
    installed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER compiled_plugin_lifecycle_updated_at BEFORE UPDATE ON compiled_plugin_lifecycle
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();
ALTER TABLE compiled_plugin_lifecycle ENABLE ROW LEVEL SECURITY;
CREATE POLICY compiled_plugin_lifecycle_platform ON compiled_plugin_lifecycle FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
ALTER TABLE compiled_plugin_lifecycle FORCE ROW LEVEL SECURITY;

CREATE TABLE compiled_plugin_migrations (
    plugin_key VARCHAR(64) NOT NULL REFERENCES compiled_plugin_lifecycle(plugin_key) ON DELETE CASCADE,
    migration_id VARCHAR(160) NOT NULL
        CHECK (migration_id ~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$'),
    migration_order SMALLINT NOT NULL CHECK (migration_order BETWEEN 0 AND 127),
    applied_for_version VARCHAR(50) NOT NULL
        CHECK (applied_for_version ~ '^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$'),
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (plugin_key, migration_id),
    UNIQUE (plugin_key, migration_order)
);
ALTER TABLE compiled_plugin_migrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY compiled_plugin_migrations_platform ON compiled_plugin_migrations FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
ALTER TABLE compiled_plugin_migrations FORCE ROW LEVEL SECURITY;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00056_plugin_lifecycle_ledger is an irreversible lifecycle authority';
END $$;
