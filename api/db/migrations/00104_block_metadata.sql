-- +migrate Up
LOCK TABLE page_block, post_revision, post_autosave IN ACCESS EXCLUSIVE MODE;
CREATE FUNCTION app_block_metadata_valid(metadata JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE
    name TEXT;
    whitespace TEXT := chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
        || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195)
        || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201)
        || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279);
BEGIN
    IF metadata IS NULL OR jsonb_typeof(metadata) <> 'object'
        OR octet_length(metadata::TEXT) > 1024
        OR metadata - ARRAY['name', 'lock', 'visibility'] <> '{}'::JSONB THEN RETURN FALSE; END IF;
    IF metadata ? 'name' THEN
        IF jsonb_typeof(metadata->'name') <> 'string' THEN RETURN FALSE; END IF;
        name := metadata->>'name';
        IF char_length(name) NOT BETWEEN 1 AND 80 OR name <> btrim(name, whitespace)
            OR EXISTS (SELECT 1 FROM generate_series(1, char_length(name)) AS characters(character_index)
                WHERE ascii(substr(name, character_index, 1)) BETWEEN 0 AND 31 OR ascii(substr(name, character_index, 1)) = 127)
            THEN RETURN FALSE; END IF;
    END IF;
    IF metadata ? 'lock' THEN
        IF jsonb_typeof(metadata->'lock') <> 'object'
            OR NOT (metadata->'lock' ?& ARRAY['move', 'remove'])
            OR (metadata->'lock') - ARRAY['move', 'remove'] <> '{}'::JSONB
            OR jsonb_typeof(metadata->'lock'->'move') <> 'boolean'
            OR jsonb_typeof(metadata->'lock'->'remove') <> 'boolean' THEN RETURN FALSE; END IF;
    END IF;
    IF metadata ? 'visibility' THEN
        IF jsonb_typeof(metadata->'visibility') <> 'object'
            OR NOT (metadata->'visibility' ?& ARRAY['mobile', 'tablet', 'desktop'])
            OR (metadata->'visibility') - ARRAY['mobile', 'tablet', 'desktop'] <> '{}'::JSONB
            OR jsonb_typeof(metadata->'visibility'->'mobile') <> 'boolean'
            OR jsonb_typeof(metadata->'visibility'->'tablet') <> 'boolean'
            OR jsonb_typeof(metadata->'visibility'->'desktop') <> 'boolean' THEN RETURN FALSE; END IF;
    END IF;
    RETURN TRUE;
END $$;

CREATE FUNCTION app_snapshot_block_valid(node JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF node IS NULL OR jsonb_typeof(node) <> 'object'
        OR NOT (node ?& ARRAY['client_id', 'parent_client_id', 'block_type', 'sort_order', 'content', 'metadata'])
        OR node - ARRAY['client_id', 'parent_client_id', 'block_type', 'sort_order', 'content', 'metadata'] <> '{}'::JSONB
        OR jsonb_typeof(node->'client_id') <> 'string' OR node->>'client_id' !~ '^[a-zA-Z0-9_-]{1,100}$'
        OR jsonb_typeof(node->'block_type') <> 'string' OR char_length(node->>'block_type') > 100
        OR node->>'block_type' !~ '^[a-z][a-z0-9]*(\.[a-z0-9]+|-[a-z0-9]+)*$'
        OR jsonb_typeof(node->'parent_client_id') NOT IN ('null', 'string')
        OR jsonb_typeof(node->'content') <> 'object'
        OR jsonb_typeof(node->'sort_order') <> 'number'
        OR NOT app_block_metadata_valid(node->'metadata') THEN RETURN FALSE; END IF;
    IF jsonb_typeof(node->'parent_client_id') = 'string'
        AND node->>'parent_client_id' !~ '^[a-zA-Z0-9_-]{1,100}$' THEN RETURN FALSE; END IF;
    RETURN (node->>'sort_order')::NUMERIC BETWEEN 0 AND 500
        AND (node->>'sort_order')::NUMERIC = trunc((node->>'sort_order')::NUMERIC);
END $$;

CREATE FUNCTION app_post_snapshot_block_metadata_valid(snapshot JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
    IF snapshot IS NULL OR jsonb_typeof(snapshot) <> 'object' THEN RETURN FALSE; END IF;
    IF NOT (snapshot ? 'blocks') THEN RETURN TRUE; END IF;
    IF jsonb_typeof(snapshot->'blocks') IS DISTINCT FROM 'object'
        OR NOT (snapshot->'blocks' ?& ARRAY['revision', 'blocks'])
        OR (snapshot->'blocks') - ARRAY['revision', 'blocks'] <> '{}'::JSONB
        OR jsonb_typeof(snapshot->'blocks'->'revision') <> 'string'
        OR snapshot->'blocks'->>'revision' !~ '^[A-Za-z0-9_-]{43}$'
        OR jsonb_typeof(snapshot#>'{blocks,blocks}') IS DISTINCT FROM 'array' THEN RETURN FALSE; END IF;
    IF jsonb_array_length(snapshot#>'{blocks,blocks}') > 500 THEN RETURN FALSE; END IF;
    RETURN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot#>'{blocks,blocks}') AS node
        WHERE NOT app_snapshot_block_valid(node));
END $$;

ALTER TABLE page_block ADD COLUMN metadata_json JSONB NOT NULL DEFAULT '{}'::JSONB,
    ADD CONSTRAINT page_block_metadata_valid CHECK (app_block_metadata_valid(metadata_json));

-- The DDL migration role uses the existing trusted policy; forced RLS stays enabled.
DO $$
DECLARE
    previous_admin TEXT := current_setting('app.is_platform_admin', true);
    retained RECORD;
    node JSONB;
BEGIN
    PERFORM set_config('app.is_platform_admin', 'true', true);
    IF NOT app_is_platform_admin() THEN RAISE EXCEPTION 'Block metadata migration requires trusted platform migration context'; END IF;
    FOR retained IN SELECT 'post_revision' AS owner, id AS identity, snapshot FROM post_revision
        UNION ALL SELECT 'post_autosave', post_id, snapshot FROM post_autosave LOOP
        IF retained.snapshot ? 'blocks' THEN
            IF jsonb_typeof(retained.snapshot->'blocks') IS DISTINCT FROM 'object'
                OR NOT (retained.snapshot->'blocks' ?& ARRAY['revision', 'blocks'])
                OR (retained.snapshot->'blocks') - ARRAY['revision', 'blocks'] <> '{}'::JSONB
                OR jsonb_typeof(retained.snapshot->'blocks'->'revision') <> 'string'
                OR retained.snapshot->'blocks'->>'revision' !~ '^[A-Za-z0-9_-]{43}$'
                OR jsonb_typeof(retained.snapshot#>'{blocks,blocks}') IS DISTINCT FROM 'array' THEN
                RAISE EXCEPTION 'Block metadata migration: malformed blocks in % %; repair the retained snapshot', retained.owner, retained.identity;
            END IF;
            IF jsonb_array_length(retained.snapshot#>'{blocks,blocks}') > 500 THEN
                RAISE EXCEPTION 'Block metadata migration: oversized tree in % %; repair the retained snapshot', retained.owner, retained.identity;
            END IF;
            FOR node IN SELECT value FROM jsonb_array_elements(retained.snapshot#>'{blocks,blocks}') LOOP
                IF NOT app_snapshot_block_valid(CASE WHEN node ? 'metadata' THEN node ELSE node || '{"metadata":{}}'::JSONB END) THEN
                    RAISE EXCEPTION 'Block metadata migration: malformed block or metadata in % %; repair the retained snapshot', retained.owner, retained.identity;
                END IF;
            END LOOP;
        END IF;
    END LOOP;
    UPDATE post_revision SET snapshot = jsonb_set(snapshot, '{blocks,blocks}', (
        SELECT COALESCE(jsonb_agg(CASE WHEN nodes.node ? 'metadata' THEN nodes.node ELSE nodes.node || '{"metadata":{}}'::JSONB END ORDER BY nodes.ordinal), '[]'::JSONB)
        FROM jsonb_array_elements(snapshot#>'{blocks,blocks}') WITH ORDINALITY AS nodes(node, ordinal)
    ), FALSE) WHERE snapshot ? 'blocks';
    UPDATE post_autosave SET snapshot = jsonb_set(snapshot, '{blocks,blocks}', (
        SELECT COALESCE(jsonb_agg(CASE WHEN nodes.node ? 'metadata' THEN nodes.node ELSE nodes.node || '{"metadata":{}}'::JSONB END ORDER BY nodes.ordinal), '[]'::JSONB)
        FROM jsonb_array_elements(snapshot#>'{blocks,blocks}') WITH ORDINALITY AS nodes(node, ordinal)
    ), FALSE) WHERE snapshot ? 'blocks';
    IF EXISTS (SELECT 1 FROM post_revision WHERE NOT app_post_snapshot_block_metadata_valid(snapshot))
        OR EXISTS (SELECT 1 FROM post_autosave WHERE NOT app_post_snapshot_block_metadata_valid(snapshot)) THEN
        RAISE EXCEPTION 'Block metadata migration did not validate every retained snapshot';
    END IF;
    PERFORM set_config('app.is_platform_admin', COALESCE(previous_admin, ''), true);
END $$;

ALTER TABLE post_revision ADD CONSTRAINT post_revision_block_metadata_valid CHECK (app_post_snapshot_block_metadata_valid(snapshot));
ALTER TABLE post_autosave ADD CONSTRAINT post_autosave_block_metadata_valid CHECK (app_post_snapshot_block_metadata_valid(snapshot));
REVOKE ALL ON FUNCTION app_block_metadata_valid(JSONB), app_snapshot_block_valid(JSONB), app_post_snapshot_block_metadata_valid(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_block_metadata_valid(JSONB), app_snapshot_block_valid(JSONB), app_post_snapshot_block_metadata_valid(JSONB) TO app_runtime;

-- +migrate Down
DO $$ BEGIN
    RAISE EXCEPTION '00104_block_metadata is irreversible: retain authored metadata and revision snapshots';
END $$;
