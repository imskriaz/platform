-- +migrate Up
-- The Setting row remains the value/scope authority. Language overrides are
-- children of that resource, not a generic object/field translation store.
ALTER TABLE setting
  ADD COLUMN primary_locale VARCHAR(20),
  ADD COLUMN revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
  ADD CONSTRAINT setting_primary_locale_valid CHECK (
    primary_locale IS NULL OR (value_kind = 'text' AND primary_locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$')
  );

CREATE FUNCTION maintain_setting_language_identity() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.revision := 1;
  ELSE
    IF OLD.primary_locale IS NOT NULL AND NEW.primary_locale IS DISTINCT FROM OLD.primary_locale THEN
      RAISE EXCEPTION 'The Setting primary language is immutable' USING ERRCODE = 'check_violation';
    END IF;
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER setting_language_identity BEFORE INSERT OR UPDATE ON setting
  FOR EACH ROW EXECUTE FUNCTION maintain_setting_language_identity();

CREATE TABLE setting_text_translation (
  setting_id BIGINT NOT NULL REFERENCES setting(id) ON DELETE CASCADE ON UPDATE CASCADE,
  locale VARCHAR(20) NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  value_text TEXT NOT NULL CHECK (CHAR_LENGTH(value_text) <= 32768),
  PRIMARY KEY (setting_id, locale)
);
ALTER TABLE setting_text_translation ENABLE ROW LEVEL SECURITY;
ALTER TABLE setting_text_translation FORCE ROW LEVEL SECURITY;

CREATE POLICY setting_text_translation_read ON setting_text_translation FOR SELECT
  USING (EXISTS (SELECT 1 FROM setting source WHERE source.id = setting_id));
CREATE POLICY setting_text_translation_write ON setting_text_translation FOR ALL
  USING (EXISTS (SELECT 1 FROM setting source WHERE source.id = setting_id AND (
    app_is_platform_admin()
    OR (source.network_id IS NOT NULL AND app_network_matches(source.network_id) AND (
      (source.site_id IS NULL AND app_is_network_admin())
      OR (source.site_id IS NOT NULL AND app_site_matches(source.site_id) AND (app_is_network_admin() OR app_is_site_admin()))
    ))
  )))
  WITH CHECK (EXISTS (SELECT 1 FROM setting source WHERE source.id = setting_id AND (
    app_is_platform_admin()
    OR (source.network_id IS NOT NULL AND app_network_matches(source.network_id) AND (
      (source.site_id IS NULL AND app_is_network_admin())
      OR (source.site_id IS NOT NULL AND app_site_matches(source.site_id) AND (app_is_network_admin() OR app_is_site_admin()))
    ))
  )));
GRANT SELECT, INSERT, UPDATE, DELETE ON setting_text_translation TO app_runtime;

CREATE FUNCTION validate_setting_text_translation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  source_locale TEXT;
  source_kind meta_value_kind;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.setting_id IS DISTINCT FROM OLD.setting_id OR NEW.locale IS DISTINCT FROM OLD.locale) THEN
    RAISE EXCEPTION 'The Setting language identity is immutable' USING ERRCODE = 'check_violation';
  END IF;
  -- Every language writer locks the parent first. Capacity and source identity
  -- checks remain serial under simultaneous writes of different locales.
  SELECT primary_locale, value_kind INTO source_locale, source_kind
    FROM setting WHERE id = NEW.setting_id FOR UPDATE;
  IF NOT FOUND OR source_kind <> 'text' OR source_locale IS NULL OR source_locale = NEW.locale THEN
    RAISE EXCEPTION 'The Setting language source is invalid' USING ERRCODE = 'check_violation';
  END IF;
  -- This immutable schema ceiling bounds retained translations. Runtime
  -- admission may be lower; updates and exact upserts still work at capacity.
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM setting_text_translation WHERE setting_id = NEW.setting_id AND locale = NEW.locale
  ) AND (SELECT COUNT(*) FROM (
    SELECT 1 FROM setting_text_translation WHERE setting_id = NEW.setting_id LIMIT 100
  ) retained) >= 100 THEN
    RAISE EXCEPTION 'The Setting language capacity is full' USING ERRCODE = 'program_limit_exceeded';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER setting_text_translation_validate BEFORE INSERT OR UPDATE ON setting_text_translation
  FOR EACH ROW EXECUTE FUNCTION validate_setting_text_translation();

CREATE FUNCTION advance_setting_translation_revision() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE setting source SET updated_at = NOW()
      FROM (SELECT DISTINCT setting_id FROM new_setting_translations) changed
      WHERE source.id = changed.setting_id;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE setting source SET updated_at = NOW()
      FROM (SELECT DISTINCT current_value.setting_id
        FROM new_setting_translations current_value JOIN old_setting_translations previous_value USING (setting_id, locale)
        WHERE current_value.value_text IS DISTINCT FROM previous_value.value_text) changed
      WHERE source.id = changed.setting_id;
  ELSE
    UPDATE setting source SET updated_at = NOW()
      FROM (SELECT DISTINCT setting_id FROM old_setting_translations) changed
      WHERE source.id = changed.setting_id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER setting_text_translation_insert_revision AFTER INSERT ON setting_text_translation
  REFERENCING NEW TABLE AS new_setting_translations FOR EACH STATEMENT EXECUTE FUNCTION advance_setting_translation_revision();
CREATE TRIGGER setting_text_translation_update_revision AFTER UPDATE ON setting_text_translation
  REFERENCING OLD TABLE AS old_setting_translations NEW TABLE AS new_setting_translations FOR EACH STATEMENT EXECUTE FUNCTION advance_setting_translation_revision();
CREATE TRIGGER setting_text_translation_delete_revision AFTER DELETE ON setting_text_translation
  REFERENCING OLD TABLE AS old_setting_translations FOR EACH STATEMENT EXECUTE FUNCTION advance_setting_translation_revision();

-- Scoped host read: inherited configuration never grants access to arbitrary
-- Setting keys or another Site. Signed fields and current release bind the
-- namespace before the function bypasses parent-row RLS for ancestry reads.
CREATE FUNCTION effective_plugin_setting_sources(
  target_network_id BIGINT, target_site_id BIGINT,
  owner_key TEXT, expected_version TEXT, field_keys TEXT[], requested_locale TEXT
) RETURNS TABLE (
  setting_key TEXT, setting_id TEXT, setting_revision TEXT,
  source_network_id TEXT, source_site_id TEXT, primary_locale TEXT,
  value_kind TEXT, value_text TEXT, value_integer TEXT, value_boolean BOOLEAN,
  translation_locale TEXT, translation_value_text TEXT
) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE
  signed_settings JSONB;
  requested_keys TEXT[];
BEGIN
  IF owner_key IS NULL OR LENGTH(owner_key) > 64 OR owner_key !~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'
    OR field_keys IS NULL OR CARDINALITY(field_keys) > 16 OR (CARDINALITY(field_keys) > 0 AND ARRAY_NDIMS(field_keys) IS DISTINCT FROM 1)
    OR EXISTS (SELECT 1 FROM unnest(field_keys) field WHERE field IS NULL OR LENGTH(field) > 48 OR field !~ '^[a-z][a-z0-9_]*$')
    OR CARDINALITY(field_keys) <> (SELECT COUNT(DISTINCT field) FROM unnest(field_keys) field)
    OR (requested_locale IS NOT NULL AND (LENGTH(requested_locale) > 20 OR requested_locale !~ '^[a-z]{2,3}(-[A-Z]{2})?$')) THEN
    RAISE EXCEPTION 'The Plugin Setting source request is invalid' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sites site JOIN public.networks network ON network.id = site.network_id
    WHERE site.network_id = target_network_id AND site.id = target_site_id AND site.status IN ('public', 'private') AND network.status = 'active')
    OR NOT (app_is_platform_admin() OR (app_network_matches(target_network_id) AND app_site_matches(target_site_id)
      AND (app_is_network_admin() OR app_is_site_admin()))) THEN
    RAISE EXCEPTION 'The Plugin Setting source scope is unavailable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT release.manifest->'application'->'settings' INTO signed_settings
    FROM public.plugin_installation_releases release JOIN public.plugin_installations installation USING (plugin_key)
    WHERE release.plugin_key = owner_key AND release.version = expected_version AND release.state = 'active'
      AND installation.removal_requested_at IS NULL;
  IF signed_settings IS NULL OR jsonb_typeof(signed_settings) <> 'array' OR jsonb_array_length(signed_settings) > 16 THEN
    RAISE EXCEPTION 'The signed Plugin Setting declaration is unavailable' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(field_keys) field WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(signed_settings) declared WHERE declared->>'key' = field
  )) THEN
    RAISE EXCEPTION 'The Plugin Setting field is undeclared' USING ERRCODE = 'check_violation';
  END IF;
  SELECT ARRAY_AGG('plugin.' || owner_key || '.setting.' || field) INTO requested_keys FROM unnest(field_keys) field;
  RETURN QUERY
    WITH ancestry AS MATERIALIZED (
      SELECT ancestor.network_id, ancestor.depth FROM network_ancestor_chain(target_network_id) ancestor
    ), candidates AS (
      SELECT source.id, source.network_id, source.site_id, source.setting_key, source.revision, source.primary_locale,
        source.value_kind, source.value_text, source.value_integer, source.value_boolean, 2 AS scope_priority, 0 AS depth
      FROM public.setting source
      WHERE source.network_id = target_network_id AND source.site_id = target_site_id AND source.setting_key = ANY(requested_keys)
      UNION ALL
      SELECT source.id, source.network_id, source.site_id, source.setting_key, source.revision, source.primary_locale,
        source.value_kind, source.value_text, source.value_integer, source.value_boolean, 1 AS scope_priority, ancestry.depth
      FROM ancestry JOIN public.setting source ON source.network_id = ancestry.network_id
      WHERE source.site_id IS NULL AND source.setting_key = ANY(requested_keys)
      UNION ALL
      SELECT source.id, source.network_id, source.site_id, source.setting_key, source.revision, source.primary_locale,
        source.value_kind, source.value_text, source.value_integer, source.value_boolean, 0 AS scope_priority, -1 AS depth
      FROM public.setting source
      WHERE source.network_id IS NULL AND source.site_id IS NULL AND source.setting_key = ANY(requested_keys)
    ), selected AS MATERIALIZED (
      SELECT DISTINCT ON (candidate.setting_key) candidate.*
      FROM candidates candidate ORDER BY candidate.setting_key, candidate.scope_priority DESC, candidate.depth DESC
    )
    SELECT candidate.setting_key::TEXT, candidate.id::TEXT, candidate.revision::TEXT,
      candidate.network_id::TEXT, candidate.site_id::TEXT, candidate.primary_locale::TEXT,
      candidate.value_kind::TEXT, candidate.value_text, candidate.value_integer::TEXT, candidate.value_boolean,
      translated.locale::TEXT, translated.value_text
    FROM selected candidate LEFT JOIN public.setting_text_translation translated
      ON translated.setting_id = candidate.id AND translated.locale = requested_locale
    ORDER BY candidate.setting_key;
END;
$$;
REVOKE ALL ON FUNCTION effective_plugin_setting_sources(BIGINT, BIGINT, TEXT, TEXT, TEXT[], TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_plugin_setting_sources(BIGINT, BIGINT, TEXT, TEXT, TEXT[], TEXT) TO app_runtime;

-- +migrate Down
DROP FUNCTION effective_plugin_setting_sources(BIGINT, BIGINT, TEXT, TEXT, TEXT[], TEXT);
DROP TRIGGER setting_text_translation_insert_revision ON setting_text_translation;
DROP TRIGGER setting_text_translation_update_revision ON setting_text_translation;
DROP TRIGGER setting_text_translation_delete_revision ON setting_text_translation;
DROP FUNCTION advance_setting_translation_revision();
DROP TRIGGER setting_text_translation_validate ON setting_text_translation;
DROP FUNCTION validate_setting_text_translation();
DROP TABLE setting_text_translation;
DROP TRIGGER setting_language_identity ON setting;
DROP FUNCTION maintain_setting_language_identity();
ALTER TABLE setting DROP CONSTRAINT setting_primary_locale_valid, DROP COLUMN revision, DROP COLUMN primary_locale;
