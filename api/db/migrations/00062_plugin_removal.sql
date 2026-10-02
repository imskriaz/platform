-- +migrate Up
-- Installation policy owns the durable removal tombstone. Immutable release
-- rows, task attempts and diagnostics remain available after uninstall.
ALTER TABLE plugin_installations
    ADD COLUMN removal_requested_at TIMESTAMPTZ,
    ADD COLUMN removed_at TIMESTAMPTZ,
    ADD COLUMN removal_task_id BIGINT REFERENCES background_tasks(id) ON DELETE SET NULL,
    ADD CONSTRAINT plugin_installations_removal_shape CHECK (
        removed_at IS NULL OR removal_requested_at IS NOT NULL
    );

-- Active public version/generation is safe descriptor metadata. Host brokers
-- fence a worker and queued task to the immutable active release row.
CREATE FUNCTION plugin_application_generation(candidate_key TEXT, candidate_version TEXT) RETURNS TEXT
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
    SELECT release.id::TEXT FROM public.plugin_installation_releases release
    JOIN public.plugin_installations installation USING (plugin_key)
    WHERE release.plugin_key = candidate_key AND release.version = candidate_version
      AND release.state = 'active' AND installation.removal_requested_at IS NULL
    LIMIT 1
$$;
REVOKE ALL ON FUNCTION plugin_application_generation(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plugin_application_generation(TEXT, TEXT) TO app_runtime;

CREATE INDEX background_tasks_plugin_pending_idx ON background_tasks ((payload->>'pluginKey'), id)
    WHERE task_type = 'plugins.dispatch' AND status = 'pending';

-- +migrate Down
DROP INDEX background_tasks_plugin_pending_idx;
DROP FUNCTION plugin_application_generation(TEXT, TEXT);
ALTER TABLE plugin_installations
    DROP CONSTRAINT plugin_installations_removal_shape,
    DROP COLUMN removal_task_id,
    DROP COLUMN removed_at,
    DROP COLUMN removal_requested_at;
