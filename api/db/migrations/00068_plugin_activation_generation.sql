-- +migrate Up
-- Artifact identity survives rollback and reinstall; activation identity does
-- not. Use a non-cycling database sequence so transaction rollback cannot reuse
-- a generation observed by an in-flight caller.
CREATE SEQUENCE plugin_activation_generation_seq AS BIGINT NO CYCLE;
REVOKE ALL ON SEQUENCE plugin_activation_generation_seq FROM PUBLIC, app_runtime;
SELECT setval('plugin_activation_generation_seq',
    GREATEST(COALESCE(MAX(id), 0) + 1, 1), FALSE) FROM plugin_installation_releases;

ALTER TABLE plugin_installation_releases ADD COLUMN activation_generation BIGINT
    CHECK (activation_generation > 0);
UPDATE plugin_installation_releases SET activation_generation = nextval('plugin_activation_generation_seq')
    WHERE state = 'active';
ALTER TABLE plugin_installation_releases ADD CONSTRAINT plugin_active_generation_shape
    CHECK (state <> 'active' OR activation_generation IS NOT NULL);

CREATE FUNCTION maintain_plugin_activation_generation() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.activation_generation IS NOT NULL THEN
            RAISE EXCEPTION 'Plugin activation generation is database-owned' USING ERRCODE = '23514';
        END IF;
        IF NEW.state = 'active' THEN
            NEW.activation_generation := nextval('public.plugin_activation_generation_seq');
        END IF;
    ELSE
        IF NEW.activation_generation IS DISTINCT FROM OLD.activation_generation THEN
            RAISE EXCEPTION 'Plugin activation generation is immutable' USING ERRCODE = '23514';
        END IF;
        IF NEW.state = 'active' AND OLD.state <> 'active' THEN
            NEW.activation_generation := nextval('public.plugin_activation_generation_seq');
        END IF;
    END IF;
    RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION maintain_plugin_activation_generation() FROM PUBLIC;
CREATE TRIGGER plugin_activation_generation BEFORE INSERT OR UPDATE ON plugin_installation_releases
    FOR EACH ROW EXECUTE FUNCTION maintain_plugin_activation_generation();

CREATE OR REPLACE FUNCTION plugin_application_generation(candidate_key TEXT, candidate_version TEXT) RETURNS TEXT
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off AS $$
    SELECT release.activation_generation::TEXT FROM public.plugin_installation_releases release
    JOIN public.plugin_installations installation USING (plugin_key)
    WHERE release.plugin_key = candidate_key AND release.version = candidate_version
      AND release.state = 'active' AND installation.removal_requested_at IS NULL
    LIMIT 1
$$;
REVOKE ALL ON FUNCTION plugin_application_generation(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plugin_application_generation(TEXT, TEXT) TO app_runtime;

-- +migrate Down
CREATE OR REPLACE FUNCTION plugin_application_generation(candidate_key TEXT, candidate_version TEXT) RETURNS TEXT
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
    SELECT release.id::TEXT FROM public.plugin_installation_releases release
    JOIN public.plugin_installations installation USING (plugin_key)
    WHERE release.plugin_key = candidate_key AND release.version = candidate_version
      AND release.state = 'active' AND installation.removal_requested_at IS NULL
    LIMIT 1
$$;
DROP TRIGGER plugin_activation_generation ON plugin_installation_releases;
DROP FUNCTION maintain_plugin_activation_generation();
ALTER TABLE plugin_installation_releases DROP CONSTRAINT plugin_active_generation_shape,
    DROP COLUMN activation_generation;
DROP SEQUENCE plugin_activation_generation_seq;
