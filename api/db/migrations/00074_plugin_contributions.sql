-- +migrate Up
-- Compiled declarations own labels and identity. Persisted Plugin role rows
-- only anchor explicit administrator decisions/assignments, never defaults.
ALTER TABLE roles ADD COLUMN plugin_owner VARCHAR(64)
    REFERENCES plugin_installations(plugin_key) ON DELETE RESTRICT;
ALTER TABLE roles DROP CONSTRAINT roles_role_key_check;
ALTER TABLE roles ADD CONSTRAINT roles_role_key_check CHECK (
    (plugin_owner IS NULL AND (role_key IN ('admin','user','guest') OR role_key ~ '^custom\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'))
    OR (plugin_owner IS NOT NULL AND role_key LIKE plugin_owner || '.%'
      AND substring(role_key FROM length(plugin_owner)+2) ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$')
);
ALTER TABLE roles DROP CONSTRAINT roles_definition_shape;
ALTER TABLE roles ADD CONSTRAINT roles_definition_shape CHECK (
    (plugin_owner IS NOT NULL AND scope_type IN ('network','site') AND definition_state='defined'
      AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
    OR (plugin_owner IS NULL AND (
      (definition_state='inherit' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
      OR (definition_state='deleted' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
      OR (definition_state='defined' AND name IS NOT NULL AND name=BTRIM(name) AND name<>''
        AND description IS NOT NULL AND description=BTRIM(description) AND (
          (role_key='guest' AND base_role_key IS NULL)
          OR (role_key='user' AND base_role_key='guest')
          OR (role_key='admin' AND base_role_key='user' AND NOT is_default)
          OR (role_key LIKE 'custom.%' AND base_role_key IN ('user','guest'))))
    ))
);

-- Global release/removal admission probes a declared key across all Sites.
CREATE INDEX post_contribution_type_idx ON post (post_type COLLATE "C") WHERE position('.' IN post_type)>0;
CREATE INDEX roles_plugin_owner_idx ON roles (plugin_owner,role_key) WHERE plugin_owner IS NOT NULL;
CREATE INDEX site_post_type_code_owner_idx ON site_post_type (code_owner,post_type) WHERE code_owner IS NOT NULL;
CREATE INDEX field_groups_post_contribution_idx ON field_groups (schema_key COLLATE "C") WHERE context_key='post' AND parent_group_id IS NULL;

-- Reference writers and release transitions share the installation fence.
-- Deletion remains possible while disabled; no trigger grants business access.
-- +migrate StatementBegin
CREATE FUNCTION fence_plugin_contribution_reference() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET row_security=off AS $$
DECLARE owner_key TEXT; reference_key TEXT; family_key TEXT; declaration JSONB; signed_manifest JSONB;
BEGIN
  IF TG_TABLE_NAME='roles' THEN
    IF TG_OP='UPDATE' AND (NEW.plugin_owner IS DISTINCT FROM OLD.plugin_owner OR NEW.role_key IS DISTINCT FROM OLD.role_key) THEN
      RAISE EXCEPTION 'Role contribution identity is immutable' USING ERRCODE='23514';
    END IF;
    owner_key:=NEW.plugin_owner; reference_key:=NEW.role_key; family_key:='roles';
  ELSIF TG_TABLE_NAME='field_groups' THEN
    IF NEW.context_key<>'post' OR NEW.parent_group_id IS NOT NULL THEN RETURN NEW; END IF;
    reference_key:=NEW.schema_key; owner_key:=split_part(reference_key,'.',1); family_key:='postTypes';
  ELSE
    reference_key:=NEW.post_type; owner_key:=split_part(reference_key,'.',1); family_key:='postTypes';
  END IF;
  IF owner_key IS NULL OR position('.' IN reference_key)=0 OR NOT EXISTS (
    SELECT 1 FROM public.plugin_installations WHERE plugin_key=owner_key
  ) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('plugin-installation:'||owner_key,0));
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='post' THEN
      IF NEW.post_type=OLD.post_type THEN RETURN NEW; END IF;
    ELSIF TG_TABLE_NAME='field_groups' THEN
      IF NEW.schema_key=OLD.schema_key AND NEW.context_key=OLD.context_key AND NEW.parent_group_id IS NOT DISTINCT FROM OLD.parent_group_id THEN RETURN NEW; END IF;
    ELSIF TG_TABLE_NAME='site_post_type' THEN
      IF NEW.post_type=OLD.post_type AND NEW.code_owner IS NOT DISTINCT FROM OLD.code_owner AND NEW.capability_key=OLD.capability_key THEN RETURN NEW; END IF;
    END IF;
  END IF;
  SELECT release.manifest INTO signed_manifest FROM public.plugin_installation_releases release
    JOIN public.plugin_installations installation USING(plugin_key)
    WHERE release.plugin_key=owner_key AND release.state='active' AND installation.removal_requested_at IS NULL;
  SELECT value INTO declaration FROM jsonb_array_elements(COALESCE(signed_manifest->'contributions'->family_key,'[]'::JSONB))
    WHERE value->>'key'=reference_key;
  IF declaration IS NULL THEN RAISE EXCEPTION 'Plugin contribution is unavailable' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='roles' THEN
    IF NOT (declaration->'scopes' ? NEW.scope_type) THEN
      RAISE EXCEPTION 'Plugin role scope is unavailable' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_TABLE_NAME='site_post_type' THEN
    IF NEW.code_owner IS DISTINCT FROM owner_key OR NEW.capability_key IS DISTINCT FROM declaration->>'capabilityKey' THEN
      RAISE EXCEPTION 'Plugin Post type identity is immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION fence_plugin_contribution_reference() FROM PUBLIC;
CREATE TRIGGER plugin_post_reference BEFORE INSERT OR UPDATE ON post FOR EACH ROW EXECUTE FUNCTION fence_plugin_contribution_reference();
CREATE TRIGGER plugin_post_type_reference BEFORE INSERT OR UPDATE ON site_post_type FOR EACH ROW EXECUTE FUNCTION fence_plugin_contribution_reference();
CREATE TRIGGER plugin_post_schema_reference BEFORE INSERT OR UPDATE ON field_groups FOR EACH ROW EXECUTE FUNCTION fence_plugin_contribution_reference();
CREATE TRIGGER plugin_role_reference BEFORE INSERT OR UPDATE ON roles FOR EACH ROW EXECUTE FUNCTION fence_plugin_contribution_reference();

-- Retained records, configuration and decisions must not silently lose their
-- signed identity during upgrade, rollback or removal. Disable/quarantine can
-- revoke execution without destroying references; reenabling restores discovery.
-- +migrate StatementBegin
CREATE FUNCTION guard_plugin_contribution_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET row_security=off AS $$
DECLARE owner_key TEXT; signed_manifest JSONB; reference RECORD; candidate JSONB;
BEGIN
  owner_key:=NEW.plugin_key;
  IF TG_TABLE_NAME='plugin_installation_releases' THEN
    IF NEW.state<>'active' THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' THEN
      IF OLD.state='active' AND NEW.manifest->'contributions' IS NOT DISTINCT FROM OLD.manifest->'contributions' THEN RETURN NEW; END IF;
    END IF;
    signed_manifest:=NEW.manifest;
  ELSE
    IF NEW.removal_requested_at IS NULL OR OLD.removal_requested_at IS NOT NULL THEN RETURN NEW; END IF;
    signed_manifest:='{}'::JSONB;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('plugin-installation:'||owner_key,0));
  FOR reference IN SELECT DISTINCT role_key,scope_type FROM public.roles WHERE plugin_owner=owner_key LOOP
    SELECT value INTO candidate FROM jsonb_array_elements(COALESCE(signed_manifest->'contributions'->'roles','[]'::JSONB)) WHERE value->>'key'=reference.role_key;
    IF candidate IS NULL OR NOT (candidate->'scopes' ? reference.scope_type) THEN
      RAISE EXCEPTION 'Plugin role decisions must be cleared before changing the declaration' USING ERRCODE='23514',CONSTRAINT='plugin_contribution_references';
    END IF;
  END LOOP;
  FOR reference IN
    SELECT type_key,MAX(capability_key) AS capability_key FROM (
      SELECT post_type AS type_key,NULL::TEXT AS capability_key FROM public.post WHERE position('.' IN post_type)>0 AND post_type COLLATE "C">=(owner_key||'.') COLLATE "C" AND post_type COLLATE "C"<(owner_key||'/') COLLATE "C"
      UNION ALL SELECT post_type,capability_key FROM public.site_post_type WHERE code_owner=owner_key
      UNION ALL SELECT schema_key,NULL::TEXT FROM public.field_groups WHERE context_key='post' AND parent_group_id IS NULL AND schema_key COLLATE "C">=(owner_key||'.') COLLATE "C" AND schema_key COLLATE "C"<(owner_key||'/') COLLATE "C"
    ) retained GROUP BY type_key
  LOOP
    SELECT value INTO candidate FROM jsonb_array_elements(COALESCE(signed_manifest->'contributions'->'postTypes','[]'::JSONB)) WHERE value->>'key'=reference.type_key;
    IF candidate IS NULL OR (reference.capability_key IS NOT NULL AND candidate->>'capabilityKey' IS DISTINCT FROM reference.capability_key)
      OR EXISTS (SELECT 1 FROM (SELECT manifest FROM public.plugin_installation_releases
          WHERE plugin_key=owner_key AND activation_generation IS NOT NULL
          ORDER BY activation_generation DESC LIMIT 1) previous,
        LATERAL jsonb_array_elements(COALESCE(previous.manifest->'contributions'->'postTypes','[]'::JSONB)) previous_type
        WHERE previous_type->>'key'=reference.type_key
          AND previous_type->>'capabilityKey' IS DISTINCT FROM candidate->>'capabilityKey') THEN
      RAISE EXCEPTION 'Plugin Post type references must be cleared before changing the declaration' USING ERRCODE='23514',CONSTRAINT='plugin_contribution_references';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION guard_plugin_contribution_lifecycle() FROM PUBLIC;
CREATE TRIGGER plugin_contribution_release BEFORE INSERT OR UPDATE ON plugin_installation_releases FOR EACH ROW EXECUTE FUNCTION guard_plugin_contribution_lifecycle();
CREATE TRIGGER plugin_contribution_removal BEFORE UPDATE ON plugin_installations FOR EACH ROW EXECUTE FUNCTION guard_plugin_contribution_lifecycle();

-- +migrate Down
DROP TRIGGER plugin_contribution_removal ON plugin_installations;
DROP TRIGGER plugin_contribution_release ON plugin_installation_releases;
DROP FUNCTION guard_plugin_contribution_lifecycle();
DROP TRIGGER plugin_role_reference ON roles;
DROP TRIGGER plugin_post_schema_reference ON field_groups;
DROP TRIGGER plugin_post_type_reference ON site_post_type;
DROP TRIGGER plugin_post_reference ON post;
DROP FUNCTION fence_plugin_contribution_reference();
DROP INDEX site_post_type_code_owner_idx;
DROP INDEX field_groups_post_contribution_idx;
DROP INDEX roles_plugin_owner_idx;
DROP INDEX post_contribution_type_idx;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM roles WHERE plugin_owner IS NOT NULL) THEN
    RAISE EXCEPTION 'Plugin role decisions must be removed before reverting contributions';
  END IF;
END $$;
ALTER TABLE roles DROP CONSTRAINT roles_definition_shape;
ALTER TABLE roles DROP CONSTRAINT roles_role_key_check;
ALTER TABLE roles DROP COLUMN plugin_owner;
ALTER TABLE roles ADD CONSTRAINT roles_role_key_check CHECK (
  role_key IN ('admin','user','guest') OR role_key ~ '^custom\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$');
ALTER TABLE roles ADD CONSTRAINT roles_definition_shape CHECK (
  (definition_state='inherit' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
  OR (definition_state='deleted' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
  OR (definition_state='defined' AND name IS NOT NULL AND name=BTRIM(name) AND name<>''
    AND description IS NOT NULL AND description=BTRIM(description) AND (
      (role_key='guest' AND base_role_key IS NULL) OR (role_key='user' AND base_role_key='guest')
      OR (role_key='admin' AND base_role_key='user' AND NOT is_default)
      OR (role_key LIKE 'custom.%' AND base_role_key IN ('user','guest')))));
