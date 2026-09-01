-- +migrate Up
-- Match the public/admin directory, search, and release-channel access paths.

DO $$
DECLARE
    kind TEXT;
    entries TEXT;
    releases TEXT;
    entry_id_column TEXT;
BEGIN
    FOREACH kind IN ARRAY ARRAY['plugin', 'theme', 'language'] LOOP
        entries := kind || '_marketplace_entries';
        releases := kind || '_marketplace_releases';
        entry_id_column := kind || '_marketplace_entry_id';

        EXECUTE format('DROP INDEX %I', kind || '_marketplace_entries_public_idx');
        EXECUTE format(
            'CREATE INDEX %I ON %I (status, updated_at DESC, id DESC)',
            kind || '_marketplace_entries_directory_idx',
            entries
        );
        EXECUTE format(
            'CREATE INDEX %I ON %I (updated_at DESC, id DESC)',
            kind || '_marketplace_entries_updated_idx',
            entries
        );
        EXECUTE format(
            'CREATE INDEX %I ON %I USING GIN (to_tsvector(''simple'', name || '' '' || summary))',
            kind || '_marketplace_entries_search_idx',
            entries
        );
        EXECUTE format(
            'CREATE INDEX %I ON %I (%I, (POSITION(''-'' IN version) > 0), reviewed_at DESC, id DESC) WHERE status = ''approved''',
            kind || '_marketplace_releases_channel_idx',
            releases,
            entry_id_column
        );
    END LOOP;
END $$;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00011_marketplace_directory_indexes is an irreversible current-state performance cutover'; END $$;
