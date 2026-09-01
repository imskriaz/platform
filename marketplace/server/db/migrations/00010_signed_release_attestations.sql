-- +migrate Up
-- Every installable release is bound to its reviewed bytes and manifest by the Marketplace signing authority.

DO $$
DECLARE
    kind TEXT;
    releases TEXT;
    entries TEXT;
    entry_id_column TEXT;
BEGIN
    FOREACH kind IN ARRAY ARRAY['plugin', 'theme', 'language'] LOOP
        releases := kind || '_marketplace_releases';
        entries := kind || '_marketplace_entries';
        entry_id_column := kind || '_marketplace_entry_id';

        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', releases, releases || '_review_shape');
        EXECUTE format('ALTER TABLE %I ADD COLUMN attestation_key_id VARCHAR(64), ADD COLUMN attestation_signature VARCHAR(86)', releases);

        EXECUTE format(
            'UPDATE %I SET status = ''quarantined'', review_note = ''Unsigned release quarantined by the signed-release cutover.'' WHERE status IN (''submitted'', ''approved'')',
            releases
        );

        EXECUTE format(
            'ALTER TABLE %I ADD CONSTRAINT %I CHECK (' ||
            '(status = ''submitted'' AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL) OR ' ||
            '(status IN (''approved'', ''rejected'') AND reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL) OR ' ||
            '(status = ''quarantined'' AND ((reviewed_by_user_id IS NULL AND reviewed_at IS NULL) OR (reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL))))',
            releases,
            releases || '_review_shape'
        );
        EXECUTE format(
            'ALTER TABLE %I ADD CONSTRAINT %I CHECK (' ||
            '(attestation_key_id IS NULL AND attestation_signature IS NULL AND status NOT IN (''submitted'', ''approved'')) OR ' ||
            '(attestation_key_id ~ ''^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$'' AND attestation_signature ~ ''^[A-Za-z0-9_-]{86}$''))',
            releases,
            releases || '_attestation_shape'
        );

        EXECUTE format(
            'UPDATE %I AS entry SET status = CASE ' ||
            'WHEN EXISTS (SELECT 1 FROM %I AS release WHERE release.%I = entry.id AND release.status = ''approved'') THEN ''published'' ' ||
            'WHEN EXISTS (SELECT 1 FROM %I AS release WHERE release.%I = entry.id AND release.status = ''submitted'') THEN ''pending_review'' ' ||
            'ELSE ''rejected'' END WHERE entry.status IN (''published'', ''pending_review'')',
            entries,
            releases,
            entry_id_column,
            releases,
            entry_id_column
        );
    END LOOP;
END $$;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00010_signed_release_attestations is an irreversible trust cutover'; END $$;
