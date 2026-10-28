-- +migrate Up
-- Metadata survives value replacement/removal; explicit privacy erasure removes it.
CREATE TABLE field_value_lock (
    context_key TEXT NOT NULL CHECK (context_key IN ('profile', 'post', 'form_draft')),
    resource_key TEXT NOT NULL CHECK (length(resource_key) BETWEEN 1 AND 200),
    network_id BIGINT NOT NULL DEFAULT 0 CHECK (network_id >= 0),
    site_id BIGINT NOT NULL DEFAULT 0 CHECK (site_id >= 0),
    owner_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
    field_id BIGINT NOT NULL REFERENCES fields(id) ON DELETE CASCADE,
    occurrence_path UUID[] NOT NULL DEFAULT '{}' CHECK (
      cardinality(occurrence_path) <= 4 AND COALESCE(array_ndims(occurrence_path), 1) = 1
      AND COALESCE(array_lower(occurrence_path, 1), 1) = 1 AND array_position(occurrence_path, NULL) IS NULL),
    first_saved_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (context_key, resource_key, network_id, site_id, field_id, occurrence_path),
    CHECK ((context_key = 'profile' AND network_id = 0 AND site_id = 0 AND owner_user_id IS NOT NULL AND resource_key = owner_user_id::TEXT)
      OR (context_key = 'post' AND network_id > 0 AND site_id > 0 AND owner_user_id IS NULL AND resource_key ~ '^[1-9][0-9]*$')
      OR (context_key = 'form_draft' AND network_id > 0 AND site_id > 0 AND owner_user_id IS NOT NULL))
);
CREATE INDEX field_value_lock_site_cleanup_idx ON field_value_lock(network_id, site_id) WHERE context_key <> 'profile';
-- Existing rows provide real creation evidence; erased historical values have none.
INSERT INTO field_value_lock (context_key, resource_key, owner_user_id, field_id, occurrence_path, first_saved_at)
  SELECT 'profile', user_id::TEXT, user_id, field_id, occurrence_path, created_at FROM user_data WHERE record_type = 'field';
INSERT INTO field_value_lock (context_key, resource_key, network_id, site_id, field_id, occurrence_path, first_saved_at)
  SELECT 'post', post_id::TEXT, network_id, site_id, field_id, occurrence_path, created_at FROM post_field_value;
-- Drafts retain only their latest saved timestamp; require retained field identity evidence.
INSERT INTO field_value_lock (context_key, resource_key, network_id, site_id, owner_user_id, field_id, occurrence_path, first_saved_at)
  SELECT 'form_draft', encode(draft.draft_key_hash, 'hex'), draft.network_id, draft.site_id, draft.owner_user_id,
    field.id, ARRAY(SELECT CASE WHEN jsonb_typeof(part) = 'string' AND part #>> '{}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (part #>> '{}')::UUID ELSE NULL END FROM jsonb_array_elements(CASE WHEN jsonb_typeof(answer->'occurrence_path') = 'array' THEN answer->'occurrence_path' ELSE '[]'::JSONB END) part), draft.updated_at
  FROM form_draft draft JOIN form ON form.id = draft.form_id
    AND form.network_id = draft.network_id AND form.site_id = draft.site_id
  CROSS JOIN LATERAL jsonb_array_elements(draft.draft_answers) answer
  JOIN fields field ON field.root_group_id = form.field_group_id AND field.field_key = answer->>'field_key'
  WHERE draft.expires_at > clock_timestamp() AND answer->'value' IS NOT NULL
    AND answer->'value' NOT IN ('null'::JSONB, '""'::JSONB, '[]'::JSONB)
    AND jsonb_typeof(answer->'occurrence_path') = 'array' AND jsonb_array_length(answer->'occurrence_path') <= 4
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(answer->'occurrence_path') = 'array' THEN answer->'occurrence_path' ELSE '[]'::JSONB END) part
      WHERE jsonb_typeof(part) <> 'string' OR part #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    AND left(draft.draft_provenance->>field.field_key, length('[' || to_json(field.id::TEXT)::TEXT || ',' || to_json(field.field_type::TEXT)::TEXT || ',' || to_json(field.value_kind::TEXT)::TEXT || ','))
      = '[' || to_json(field.id::TEXT)::TEXT || ',' || to_json(field.field_type::TEXT)::TEXT || ',' || to_json(field.value_kind::TEXT)::TEXT || ','
  ON CONFLICT DO NOTHING;
ALTER TABLE field_value_lock ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_value_lock FORCE ROW LEVEL SECURITY;
CREATE POLICY field_value_lock_scope ON field_value_lock FOR ALL
  USING ((context_key = 'profile' AND app_user_matches(owner_user_id))
    OR (context_key <> 'profile' AND app_network_matches(network_id) AND app_site_matches(site_id)
      AND (context_key = 'post' OR app_user_matches(owner_user_id))))
  WITH CHECK ((context_key = 'profile' AND app_user_matches(owner_user_id))
    OR (context_key <> 'profile' AND app_network_matches(network_id) AND app_site_matches(site_id)
      AND (context_key = 'post' OR app_user_matches(owner_user_id))));
REVOKE ALL ON field_value_lock FROM PUBLIC, app_runtime;
GRANT SELECT, INSERT, DELETE ON field_value_lock TO app_runtime;

CREATE FUNCTION field_value_lock_insert_clock() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  NEW.first_saved_at = clock_timestamp();
  IF NOT EXISTS (SELECT 1 FROM public.fields field JOIN public.field_groups root ON root.id = field.root_group_id
    WHERE field.id = NEW.field_id AND root.context_key = CASE WHEN NEW.context_key = 'form_draft' THEN 'form' ELSE NEW.context_key END
      AND (NEW.context_key = 'profile' OR (root.network_id = NEW.network_id AND root.site_id = NEW.site_id)))
    OR NOT public.field_occurrence_path_is_valid(NEW.field_id, NEW.occurrence_path) THEN
    RAISE EXCEPTION 'Invalid field first-save identity' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.context_key = 'post' AND NOT EXISTS (SELECT 1 FROM public.post source JOIN public.fields field ON field.id = NEW.field_id
    JOIN public.field_groups root ON root.id = field.root_group_id WHERE source.id::TEXT = NEW.resource_key
      AND source.network_id = NEW.network_id AND source.site_id = NEW.site_id AND source.post_type = root.schema_key) THEN
    RAISE EXCEPTION 'Invalid Post first-save owner' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.context_key = 'form_draft' AND NOT EXISTS (SELECT 1 FROM public.form_draft draft JOIN public.form source ON source.id = draft.form_id
    JOIN public.fields field ON field.root_group_id = source.field_group_id AND field.id = NEW.field_id
    WHERE encode(draft.draft_key_hash, 'hex') = NEW.resource_key AND draft.network_id = NEW.network_id AND draft.site_id = NEW.site_id
      AND draft.owner_user_id = NEW.owner_user_id AND draft.expires_at > clock_timestamp()) THEN
    RAISE EXCEPTION 'Invalid Form draft first-save owner' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION field_value_lock_insert_clock() FROM PUBLIC, app_runtime;
CREATE TRIGGER field_value_lock_insert_clock BEFORE INSERT ON field_value_lock FOR EACH ROW EXECUTE FUNCTION field_value_lock_insert_clock();

CREATE FUNCTION field_value_lock_post_cleanup() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
  DELETE FROM public.field_value_lock WHERE context_key = 'post' AND resource_key = OLD.id::TEXT
    AND network_id = OLD.network_id AND site_id = OLD.site_id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION field_value_lock_post_cleanup() FROM PUBLIC, app_runtime;
CREATE TRIGGER field_value_lock_post_cleanup AFTER DELETE ON post FOR EACH ROW EXECUTE FUNCTION field_value_lock_post_cleanup();

CREATE FUNCTION field_value_lock_site_cleanup() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
  DELETE FROM public.field_value_lock WHERE context_key <> 'profile' AND network_id = OLD.network_id AND site_id = OLD.id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION field_value_lock_site_cleanup() FROM PUBLIC, app_runtime;
CREATE TRIGGER field_value_lock_site_cleanup AFTER DELETE ON sites FOR EACH ROW EXECUTE FUNCTION field_value_lock_site_cleanup();

CREATE FUNCTION field_value_lock_draft_cleanup() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
  DELETE FROM public.field_value_lock WHERE context_key = 'form_draft' AND resource_key = encode(OLD.draft_key_hash, 'hex')
    AND network_id = OLD.network_id AND site_id = OLD.site_id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION field_value_lock_draft_cleanup() FROM PUBLIC, app_runtime;
CREATE TRIGGER field_value_lock_draft_cleanup AFTER DELETE ON form_draft FOR EACH ROW EXECUTE FUNCTION field_value_lock_draft_cleanup();

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00114_field_value_locks preserves first-save history and cannot be reversed'; END $$;
