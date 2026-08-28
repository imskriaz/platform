-- +migrate Up
-- Translation values stay in each resource authority so authorization,
-- validation, revisions, publishing, and fallback behavior cannot diverge.
DROP TABLE translation_override;
DROP FUNCTION increment_translation_override_revision();

-- +migrate Down
CREATE TABLE translation_override (
    id BIGSERIAL PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE,
    site_id BIGINT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    object_type TEXT NOT NULL CHECK (object_type ~ '^[a-z][a-z0-9_.-]{0,79}$'),
    object_id TEXT NOT NULL CHECK (length(object_id) BETWEEN 1 AND 200),
    locale TEXT NOT NULL CHECK (locale ~ '^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{1,8})*$'),
    fields JSONB NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (network_id, site_id, object_type, object_id, locale)
);
CREATE INDEX translation_override_lookup ON translation_override (network_id, site_id, object_type, object_id);
CREATE FUNCTION increment_translation_override_revision() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.revision = OLD.revision + 1; NEW.updated_at = NOW(); RETURN NEW; END; $$;
CREATE TRIGGER translation_override_revision BEFORE UPDATE ON translation_override FOR EACH ROW EXECUTE FUNCTION increment_translation_override_revision();
ALTER TABLE translation_override ENABLE ROW LEVEL SECURITY;
CREATE POLICY translation_override_access ON translation_override FOR ALL
 USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
 WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
ALTER TABLE translation_override FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON translation_override TO app_runtime;
GRANT USAGE, SELECT ON SEQUENCE translation_override_id_seq TO app_runtime;
