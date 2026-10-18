-- +migrate Up
LOCK TABLE page_block, post_revision, post_autosave IN SHARE ROW EXCLUSIVE MODE;
CREATE FUNCTION app_block_style_values_valid(style JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE property RECORD; choices TEXT[];
BEGIN
    IF style IS NULL OR jsonb_typeof(style) <> 'object'
        OR style - ARRAY['align','padding','margin','gap','typography','color','background','border','radius','shadow'] <> '{}'::JSONB THEN RETURN FALSE; END IF;
    FOR property IN SELECT key, value FROM jsonb_each(style) LOOP
        IF jsonb_typeof(property.value) <> 'string' THEN RETURN FALSE; END IF;
        choices := CASE property.key
            WHEN 'align' THEN ARRAY['start','center','end','wide','full']
            WHEN 'padding' THEN ARRAY['none','component','section','gutter','card']
            WHEN 'margin' THEN ARRAY['none','component','section','gutter','card']
            WHEN 'gap' THEN ARRAY['none','component','section','gutter','card']
            WHEN 'typography' THEN ARRAY['body','heading','mono']
            WHEN 'color' THEN ARRAY['text','muted','primary','secondary','accent']
            WHEN 'background' THEN ARRAY['none','background','surface','primary','secondary','accent']
            WHEN 'border' THEN ARRAY['none','standard']
            WHEN 'radius' THEN ARRAY['none','control','card']
            WHEN 'shadow' THEN ARRAY['none','card']
        END;
        IF choices IS NULL OR NOT (property.value #>> '{}') = ANY(choices) THEN RETURN FALSE; END IF;
    END LOOP;
    RETURN TRUE;
END $$;
CREATE FUNCTION app_block_style_valid(style JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE device_style JSONB;
BEGIN
    IF style IS NULL OR jsonb_typeof(style) <> 'object' OR octet_length(style::TEXT) > 3072
        OR NOT app_block_style_values_valid(style - 'responsive') THEN RETURN FALSE; END IF;
    IF style ? 'responsive' THEN
        IF jsonb_typeof(style->'responsive') <> 'object'
            OR (style->'responsive') - ARRAY['mobile','tablet','desktop'] <> '{}'::JSONB THEN RETURN FALSE; END IF;
        FOR device_style IN SELECT value FROM jsonb_each(style->'responsive') LOOP
            IF NOT app_block_style_values_valid(device_style) THEN RETURN FALSE; END IF;
        END LOOP;
    END IF;
    RETURN TRUE;
END $$;
CREATE OR REPLACE FUNCTION app_block_metadata_valid(metadata JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE
    name TEXT;
    whitespace TEXT := chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
        || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195)
        || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201)
        || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279);
BEGIN
    IF metadata IS NULL OR jsonb_typeof(metadata) <> 'object'
        OR octet_length(metadata::TEXT) > 4096
        OR metadata - ARRAY['name', 'lock', 'visibility', 'style'] <> '{}'::JSONB THEN RETURN FALSE; END IF;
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
    IF metadata ? 'style' AND NOT app_block_style_valid(metadata->'style') THEN RETURN FALSE; END IF;
    RETURN TRUE;
END $$;
REVOKE ALL ON FUNCTION app_block_style_values_valid(JSONB), app_block_style_valid(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_block_style_values_valid(JSONB), app_block_style_valid(JSONB) TO app_runtime;
-- +migrate Down
DO $$ BEGIN
    RAISE EXCEPTION '00105_block_styles is irreversible: retain authored presentation and historical metadata';
END $$;
