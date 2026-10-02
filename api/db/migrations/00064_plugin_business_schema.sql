-- +migrate Up
-- Signed declarations are contracts; these migrations and the executed schema
-- are the schema authority. No downloaded executable SQL is accepted.
CREATE TABLE plugin_schema_migrations (
    plugin_key VARCHAR(64) NOT NULL REFERENCES plugin_installations(plugin_key),
    migration_id VARCHAR(160) NOT NULL,
    migration_order SMALLINT NOT NULL CHECK (migration_order BETWEEN 0 AND 31),
    declaration_hash CHAR(32) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (plugin_key, migration_id), UNIQUE (plugin_key, migration_order)
);
ALTER TABLE plugin_schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE plugin_schema_migrations FORCE ROW LEVEL SECURITY;
CREATE POLICY plugin_schema_migrations_platform ON plugin_schema_migrations FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
GRANT SELECT ON plugin_schema_migrations TO app_runtime;

CREATE TABLE plugin_owned_relations (
    plugin_key VARCHAR(64) NOT NULL REFERENCES plugin_installations(plugin_key),
    relation_key VARCHAR(32) NOT NULL CHECK (relation_key ~ '^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$'),
    scope VARCHAR(4) NOT NULL CHECK (scope IN ('site', 'user')),
    removal VARCHAR(6) NOT NULL CHECK (removal IN ('purge', 'retain')),
    PRIMARY KEY (plugin_key, relation_key)
);
ALTER TABLE plugin_owned_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE plugin_owned_relations FORCE ROW LEVEL SECURITY;
CREATE POLICY plugin_owned_relations_platform ON plugin_owned_relations FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
GRANT SELECT ON plugin_owned_relations TO app_runtime;

-- Derived schema metadata identifies which typed columns admit language
-- overrides. Runtime callers cannot register or change these declarations.
CREATE TABLE plugin_owned_translation_fields (
    plugin_key VARCHAR(64) NOT NULL,
    relation_key VARCHAR(32) NOT NULL,
    field_key VARCHAR(32) NOT NULL,
    maximum_length SMALLINT NOT NULL CHECK (maximum_length BETWEEN 1 AND 4096),
    PRIMARY KEY (plugin_key, relation_key, field_key),
    FOREIGN KEY (plugin_key, relation_key) REFERENCES plugin_owned_relations(plugin_key, relation_key)
);
ALTER TABLE plugin_owned_translation_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE plugin_owned_translation_fields FORCE ROW LEVEL SECURITY;
CREATE POLICY plugin_translation_metadata_read ON plugin_owned_translation_fields FOR SELECT USING (true);
CREATE POLICY plugin_translation_metadata_write ON plugin_owned_translation_fields FOR ALL
    USING (app_is_platform_admin()) WITH CHECK (app_is_platform_admin());
GRANT SELECT ON plugin_owned_translation_fields TO app_runtime;

-- +migrate StatementBegin
CREATE FUNCTION plugin_schema_name(owner_key TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
    SELECT 'plugin_' || substring(encode(sha256(convert_to(owner_key, 'UTF8')), 'hex'), 1, 56)
$$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_schema_name(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plugin_schema_name(TEXT) TO app_runtime;

-- Scope columns are constrained facts, not caller-controlled labels. The normal
-- row context must also be able to see its canonical Site under existing RLS.
-- +migrate StatementBegin
CREATE FUNCTION plugin_record_scope_valid() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.sites WHERE id = NEW.site_id AND network_id = NEW.network_id)
    THEN RAISE EXCEPTION 'Plugin record Site scope is invalid' USING ERRCODE = '23514'; END IF;
    IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.network_id <> OLD.network_id
        OR NEW.site_id <> OLD.site_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.primary_locale <> OLD.primary_locale)
    THEN RAISE EXCEPTION 'Plugin record identity is immutable' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_record_scope_valid() FROM PUBLIC;

-- +migrate StatementBegin
CREATE FUNCTION plugin_translation_scope_valid() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE parent RECORD; maximum_length INTEGER;
BEGIN
    IF TG_NARGS <> 2 OR TG_TABLE_SCHEMA <> public.plugin_schema_name(TG_ARGV[0])
        OR TG_TABLE_NAME <> TG_ARGV[1] || '_translations'
    THEN RAISE EXCEPTION 'Plugin translation declaration is invalid' USING ERRCODE = '23514'; END IF;
    SELECT metadata.maximum_length INTO maximum_length
        FROM public.plugin_owned_translation_fields metadata
        WHERE metadata.plugin_key = TG_ARGV[0] AND metadata.relation_key = TG_ARGV[1] AND metadata.field_key = NEW.field_key;
    IF NOT FOUND OR length(NEW.value) > maximum_length
    THEN RAISE EXCEPTION 'Plugin translation field is invalid' USING ERRCODE = '23514'; END IF;
    EXECUTE format('SELECT network_id, site_id, user_id, primary_locale FROM %I.%I WHERE id = $1 FOR KEY SHARE',
        TG_TABLE_SCHEMA, TG_ARGV[1]) INTO parent USING NEW.record_id;
    IF parent.network_id IS NULL OR parent.network_id <> NEW.network_id OR parent.site_id <> NEW.site_id
        OR parent.user_id IS DISTINCT FROM NEW.user_id OR parent.primary_locale = NEW.locale
    THEN RAISE EXCEPTION 'Plugin translation scope is invalid' USING ERRCODE = '23514'; END IF;
    IF TG_OP = 'UPDATE' AND (NEW.record_id <> OLD.record_id OR NEW.field_key <> OLD.field_key OR NEW.locale <> OLD.locale
        OR NEW.network_id <> OLD.network_id OR NEW.site_id <> OLD.site_id OR NEW.user_id IS DISTINCT FROM OLD.user_id)
    THEN RAISE EXCEPTION 'Plugin translation identity is immutable' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_translation_scope_valid() FROM PUBLIC;

-- +migrate StatementBegin
CREATE FUNCTION plugin_schema_column_sql(declaration JSONB) RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE column_key TEXT := declaration->>'key'; kind TEXT := declaration->>'kind';
    minimum NUMERIC; maximum NUMERIC; default_integer NUMERIC; maximum_length INTEGER; default_text TEXT;
BEGIN
    IF jsonb_typeof(declaration) IS DISTINCT FROM 'object' OR column_key IS NULL OR length(column_key) > 32
        OR column_key !~ '^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$' OR column_key ~ '[[:cntrl:]]'
        OR column_key = ANY(ARRAY['id','network_id','site_id','user_id','revision','created_at','updated_at','deleted_at','locale','primary_locale'])
        OR EXISTS (SELECT 1 FROM jsonb_object_keys(declaration) key WHERE key NOT IN ('key','kind','minimum','maximum','default','maxLength','translatable'))
    THEN RAISE EXCEPTION 'Invalid Plugin column declaration'; END IF;
    IF kind = 'integer' THEN
        IF jsonb_typeof(declaration->'minimum') IS DISTINCT FROM 'number' OR jsonb_typeof(declaration->'maximum') IS DISTINCT FROM 'number'
            OR jsonb_typeof(declaration->'default') IS DISTINCT FROM 'number' OR declaration ? 'maxLength' OR declaration ? 'translatable'
        THEN RAISE EXCEPTION 'Invalid Plugin integer declaration'; END IF;
        minimum := (declaration->>'minimum')::NUMERIC; maximum := (declaration->>'maximum')::NUMERIC;
        default_integer := (declaration->>'default')::NUMERIC;
        IF minimum <> trunc(minimum) OR maximum <> trunc(maximum) OR default_integer <> trunc(default_integer)
            OR minimum < -9007199254740991 OR maximum > 9007199254740991 OR maximum < minimum
            OR default_integer NOT BETWEEN minimum AND maximum THEN RAISE EXCEPTION 'Invalid Plugin integer bounds'; END IF;
        RETURN format('%I BIGINT NOT NULL DEFAULT %s CHECK (%I BETWEEN %s AND %s)', column_key, default_integer, column_key, minimum, maximum);
    ELSIF kind = 'boolean' THEN
        IF jsonb_typeof(declaration->'default') IS DISTINCT FROM 'boolean' OR declaration ?| ARRAY['minimum','maximum','maxLength','translatable']
        THEN RAISE EXCEPTION 'Invalid Plugin boolean declaration'; END IF;
        RETURN format('%I BOOLEAN NOT NULL DEFAULT %s', column_key, declaration->>'default');
    ELSIF kind = 'text' THEN
        IF jsonb_typeof(declaration->'maxLength') IS DISTINCT FROM 'number' OR jsonb_typeof(declaration->'default') IS DISTINCT FROM 'string'
            OR jsonb_typeof(declaration->'translatable') IS DISTINCT FROM 'boolean' OR declaration ?| ARRAY['minimum','maximum']
        THEN RAISE EXCEPTION 'Invalid Plugin text declaration'; END IF;
        maximum_length := (declaration->>'maxLength')::INTEGER; default_text := declaration->>'default';
        IF (declaration->>'maxLength')::NUMERIC <> trunc((declaration->>'maxLength')::NUMERIC)
            OR maximum_length NOT BETWEEN 1 AND 4096 OR length(default_text) > maximum_length
            OR ((declaration->>'translatable')::BOOLEAN AND default_text <> '')
        THEN RAISE EXCEPTION 'Invalid Plugin text bounds'; END IF;
        RETURN format('%I VARCHAR(%s) NOT NULL DEFAULT %L', column_key, maximum_length, default_text);
    END IF;
    RAISE EXCEPTION 'Invalid Plugin column kind';
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_schema_column_sql(JSONB) FROM PUBLIC;

-- +migrate StatementBegin
CREATE FUNCTION plugin_schema_apply(candidate_release_id BIGINT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE release_row RECORD; persistence JSONB; migration JSONB; change JSONB; definition JSONB; column_definition JSONB;
    owner_schema TEXT; relation_name TEXT; relation_scope TEXT; relation_removal TEXT; ddl TEXT; policy TEXT;
    migration_index INTEGER := 0; recorded RECORD; relation_count INTEGER; column_count INTEGER;
BEGIN
    IF NOT public.app_is_platform_admin() THEN RAISE EXCEPTION 'Plugin schema authorization required' USING ERRCODE = '42501'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('plugin-reconciliation', 0));
    SELECT release.*, installation.removal_requested_at INTO release_row
    FROM public.plugin_installation_releases release JOIN public.plugin_installations installation USING (plugin_key)
    WHERE release.id = candidate_release_id AND release.state IN ('active','staged','retired') FOR UPDATE OF release, installation;
    IF NOT FOUND OR release_row.removal_requested_at IS NOT NULL THEN RAISE EXCEPTION 'Plugin release is unavailable'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('plugin-installation:' || release_row.plugin_key, 0));
    persistence := release_row.manifest->'persistence';
    IF persistence IS NULL THEN
        IF EXISTS (SELECT 1 FROM public.plugin_schema_migrations WHERE plugin_key = release_row.plugin_key)
        THEN RAISE EXCEPTION 'Plugin migration prefix was removed'; END IF;
        RETURN;
    END IF;
    IF jsonb_typeof(persistence) IS DISTINCT FROM 'object' OR persistence->>'sdkVersion' IS DISTINCT FROM '1'
        OR jsonb_typeof(persistence->'migrations') IS DISTINCT FROM 'array' OR jsonb_array_length(persistence->'migrations') NOT BETWEEN 1 AND 32
        OR EXISTS (SELECT 1 FROM jsonb_object_keys(persistence) key WHERE key NOT IN ('sdkVersion','migrations'))
    THEN RAISE EXCEPTION 'Invalid Plugin persistence declaration'; END IF;
    IF release_row.state <> 'retired' AND EXISTS (SELECT 1 FROM public.plugin_schema_migrations
        WHERE plugin_key = release_row.plugin_key AND migration_order >= jsonb_array_length(persistence->'migrations'))
    THEN RAISE EXCEPTION 'Plugin migration prefix was removed'; END IF;
    owner_schema := public.plugin_schema_name(release_row.plugin_key);
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', owner_schema);
    EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', owner_schema);
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', owner_schema);
    FOR migration IN SELECT value FROM jsonb_array_elements(persistence->'migrations') LOOP
        IF jsonb_typeof(migration) IS DISTINCT FROM 'object' OR migration->>'id' IS NULL OR migration->>'id' NOT LIKE release_row.plugin_key || '.%'
            OR length(migration->>'id') > 160 OR jsonb_typeof(migration->'changes') IS DISTINCT FROM 'array'
            OR jsonb_array_length(migration->'changes') NOT BETWEEN 1 AND 8
            OR EXISTS (SELECT 1 FROM jsonb_object_keys(migration) key WHERE key NOT IN ('id','changes'))
        THEN RAISE EXCEPTION 'Invalid Plugin migration'; END IF;
        SELECT * INTO recorded FROM public.plugin_schema_migrations
            WHERE plugin_key = release_row.plugin_key AND migration_order = migration_index;
        IF FOUND THEN
            IF recorded.migration_id <> migration->>'id' OR recorded.declaration_hash <> md5(migration::TEXT)
            THEN RAISE EXCEPTION 'Plugin migration declaration drift'; END IF;
            migration_index := migration_index + 1; CONTINUE;
        END IF;
        FOR change IN SELECT value FROM jsonb_array_elements(migration->'changes') LOOP
            IF change->>'kind' = 'createTable' THEN
                definition := change->'table'; relation_name := definition->>'key';
                relation_scope := definition->>'scope'; relation_removal := definition->>'removal';
                SELECT count(*) INTO relation_count FROM public.plugin_owned_relations WHERE plugin_key = release_row.plugin_key;
                IF relation_count >= 8 OR relation_name IS NULL OR length(relation_name) > 32
                    OR relation_name !~ '^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$' OR relation_name ~ '[[:cntrl:]]' OR relation_name LIKE '%\_translations' ESCAPE '\'
                    OR relation_scope IS NULL OR relation_scope NOT IN ('site','user')
                    OR relation_removal IS NULL OR relation_removal NOT IN ('purge','retain') OR jsonb_typeof(definition->'columns') IS DISTINCT FROM 'array'
                    OR jsonb_array_length(definition->'columns') NOT BETWEEN 1 AND 16
                THEN RAISE EXCEPTION 'Invalid Plugin relation'; END IF;
                INSERT INTO public.plugin_owned_relations VALUES (release_row.plugin_key, relation_name, relation_scope, relation_removal);
                ddl := format('CREATE TABLE %I.%I (id UUID PRIMARY KEY, network_id BIGINT NOT NULL REFERENCES public.networks(id), '
                    'site_id BIGINT NOT NULL REFERENCES public.sites(id), user_id BIGINT REFERENCES public.users(id), '
                    'primary_locale VARCHAR(16) NOT NULL CHECK (primary_locale ~ ''^[a-z]{2,3}(?:-[A-Z]{2})?$''), revision BIGINT NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 9007199254740991), '
                    'created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), deleted_at TIMESTAMPTZ', owner_schema, relation_name);
                IF relation_scope = 'user' THEN ddl := ddl || ', CHECK (user_id IS NOT NULL)'; END IF;
                FOR column_definition IN SELECT value FROM jsonb_array_elements(definition->'columns') LOOP
                    ddl := ddl || ', ' || public.plugin_schema_column_sql(column_definition);
                END LOOP;
                EXECUTE ddl || ')';
                -- This composite index serves deterministic Site pages and scoped cleanup.
                EXECUTE format('CREATE INDEX ON %I.%I (network_id, site_id, %sid)', owner_schema, relation_name,
                    CASE WHEN relation_scope = 'user' THEN 'user_id, ' ELSE '' END);
                EXECUTE format('CREATE TRIGGER plugin_record_scope BEFORE INSERT OR UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION public.plugin_record_scope_valid()', owner_schema, relation_name);
                EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', owner_schema, relation_name);
                EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', owner_schema, relation_name);
                policy := 'public.app_network_matches(network_id) AND public.app_site_matches(site_id)';
                IF relation_scope = 'user' THEN policy := policy || ' AND public.app_user_matches(user_id)'; END IF;
                EXECUTE format('CREATE POLICY plugin_scope ON %I.%I FOR ALL USING (%s) WITH CHECK (%s)', owner_schema, relation_name, policy, policy);
                EXECUTE format('CREATE POLICY plugin_cleanup ON %I.%I FOR DELETE USING (public.app_is_platform_admin())', owner_schema, relation_name);
                EXECUTE format('CREATE POLICY plugin_cleanup_read ON %I.%I FOR SELECT USING (public.app_is_platform_admin())', owner_schema, relation_name);
                EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC', owner_schema, relation_name);
                EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I.%I TO app_runtime', owner_schema, relation_name);
                FOR column_definition IN SELECT value FROM jsonb_array_elements(definition->'columns') LOOP
                    IF column_definition->>'kind' = 'text' AND (column_definition->>'translatable')::BOOLEAN THEN
                        INSERT INTO public.plugin_owned_translation_fields VALUES
                            (release_row.plugin_key, relation_name, column_definition->>'key', (column_definition->>'maxLength')::INTEGER);
                    END IF;
                END LOOP;
            ELSIF change->>'kind' = 'addColumns' THEN
                relation_name := change->>'tableKey';
                IF NOT EXISTS (SELECT 1 FROM public.plugin_owned_relations WHERE plugin_key = release_row.plugin_key AND plugin_owned_relations.relation_key = relation_name)
                    OR jsonb_typeof(change->'columns') IS DISTINCT FROM 'array' OR jsonb_array_length(change->'columns') NOT BETWEEN 1 AND 16
                THEN RAISE EXCEPTION 'Invalid Plugin column addition'; END IF;
                SELECT count(*) - 9 INTO column_count FROM information_schema.columns
                    WHERE table_schema = owner_schema AND table_name = relation_name;
                IF column_count + jsonb_array_length(change->'columns') > 16 THEN RAISE EXCEPTION 'Plugin relation column capacity exceeded'; END IF;
                FOR column_definition IN SELECT value FROM jsonb_array_elements(change->'columns') LOOP
                    EXECUTE format('ALTER TABLE %I.%I ADD COLUMN %s', owner_schema, relation_name, public.plugin_schema_column_sql(column_definition));
                    IF column_definition->>'kind' = 'text' AND (column_definition->>'translatable')::BOOLEAN THEN
                        INSERT INTO public.plugin_owned_translation_fields VALUES
                            (release_row.plugin_key, relation_name, column_definition->>'key', (column_definition->>'maxLength')::INTEGER);
                    END IF;
                END LOOP;
            ELSE RAISE EXCEPTION 'Invalid Plugin migration change'; END IF;
            -- One translation relation per typed resource; original content stays in
            -- its declared column. Identity is record + field + locale, never copied.
            IF to_regclass(format('%I.%I', owner_schema, relation_name || '_translations')) IS NULL THEN
                EXECUTE format('CREATE TABLE %I.%I (record_id UUID NOT NULL REFERENCES %I.%I(id) ON DELETE CASCADE, '
                    'field_key VARCHAR(32) NOT NULL, locale VARCHAR(16) NOT NULL CHECK (locale ~ %L), '
                    'value VARCHAR(4096) NOT NULL, network_id BIGINT NOT NULL, site_id BIGINT NOT NULL, user_id BIGINT, '
                    'PRIMARY KEY (record_id, locale, field_key))', owner_schema, relation_name || '_translations', owner_schema, relation_name, '^[a-z]{2,3}(?:-[A-Z]{2})?$');
                EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', owner_schema, relation_name || '_translations');
                EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', owner_schema, relation_name || '_translations');
                SELECT scope INTO relation_scope FROM public.plugin_owned_relations
                    WHERE plugin_key = release_row.plugin_key AND plugin_owned_relations.relation_key = relation_name;
                policy := 'public.app_network_matches(network_id) AND public.app_site_matches(site_id)';
                IF relation_scope = 'user' THEN policy := policy || ' AND public.app_user_matches(user_id)'; END IF;
                EXECUTE format('CREATE POLICY plugin_scope ON %I.%I FOR ALL USING (%s) WITH CHECK (%s)', owner_schema, relation_name || '_translations', policy, policy);
                EXECUTE format('CREATE POLICY plugin_cleanup ON %I.%I FOR DELETE USING (public.app_is_platform_admin())', owner_schema, relation_name || '_translations');
                EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC', owner_schema, relation_name || '_translations');
                EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I.%I TO app_runtime', owner_schema, relation_name || '_translations');
                EXECUTE format('CREATE TRIGGER plugin_translation_scope BEFORE INSERT OR UPDATE ON %I.%I '
                    'FOR EACH ROW EXECUTE FUNCTION public.plugin_translation_scope_valid(%L, %L)',
                    owner_schema, relation_name || '_translations', release_row.plugin_key, relation_name);
            END IF;
        END LOOP;
        INSERT INTO public.plugin_schema_migrations VALUES (release_row.plugin_key, migration->>'id', migration_index, md5(migration::TEXT), NOW());
        migration_index := migration_index + 1;
    END LOOP;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_schema_apply(BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plugin_schema_apply(BIGINT) TO app_runtime;

-- +migrate StatementBegin
CREATE FUNCTION plugin_schema_cleanup(owner_key TEXT, batch_size INTEGER) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE relation RECORD; owner_schema TEXT; deleted_rows INTEGER; has_more BOOLEAN := FALSE;
BEGIN
    IF NOT public.app_is_platform_admin() OR batch_size IS NULL OR batch_size NOT BETWEEN 1 AND 1000
    THEN RAISE EXCEPTION 'Plugin cleanup authorization required' USING ERRCODE = '42501'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.plugin_installations WHERE plugin_key = owner_key AND removal_requested_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Plugin removal is not requested'; END IF;
    owner_schema := public.plugin_schema_name(owner_key);
    FOR relation IN SELECT relation_key FROM public.plugin_owned_relations WHERE plugin_key = owner_key AND removal = 'purge' ORDER BY relation_key LIMIT 8 LOOP
        EXECUTE format('WITH doomed AS (SELECT id FROM %I.%I ORDER BY id LIMIT $1 FOR UPDATE) '
            'DELETE FROM %I.%I record USING doomed WHERE record.id = doomed.id', owner_schema, relation.relation_key, owner_schema, relation.relation_key) USING batch_size;
        GET DIAGNOSTICS deleted_rows = ROW_COUNT;
        has_more := has_more OR deleted_rows = batch_size;
    END LOOP;
    RETURN NOT has_more;
END $$;
-- +migrate StatementEnd
REVOKE ALL ON FUNCTION plugin_schema_cleanup(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plugin_schema_cleanup(TEXT, INTEGER) TO app_runtime;

-- +migrate Down
-- Dropping these authorities would lose owned migration and retention evidence.
-- +migrate StatementBegin
DO $$ BEGIN RAISE EXCEPTION '00064_plugin_business_schema is an irreversible schema authority'; END $$;
-- +migrate StatementEnd
