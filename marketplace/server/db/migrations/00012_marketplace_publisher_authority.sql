-- +migrate Up
-- Applied history is immutable. Stop before discarding metadata placed on the
-- wrong authority; the owning operations guide describes export/review recovery.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM plugin_marketplace_entries WHERE locale IS NOT NULL OR flag_emoji IS NOT NULL) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace metadata recovery required: export and review misplaced Plugin locale/flag metadata before applying 00012; no data changed';
    END IF;
    IF EXISTS (SELECT 1 FROM plugin_marketplace_entries WHERE char_length(plugin_key) > 64)
       OR EXISTS (SELECT 1 FROM theme_marketplace_entries WHERE char_length(theme_key) > 64)
       OR EXISTS (SELECT 1 FROM language_marketplace_entries WHERE char_length(language_key) > 64) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace identity recovery required: review entries exceeding the canonical 64-character extension key before applying 00012; no data changed';
    END IF;
    IF EXISTS (SELECT 1 FROM plugin_marketplace_entries WHERE slug IN ('submissions', 'submission-access'))
       OR EXISTS (SELECT 1 FROM theme_marketplace_entries WHERE slug IN ('submissions', 'submission-access'))
       OR EXISTS (SELECT 1 FROM language_marketplace_entries WHERE slug IN ('submissions', 'submission-access')) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace route identity recovery required: review reserved entry slugs before applying 00012; no data changed';
    END IF;
END $$;

ALTER TABLE plugin_marketplace_entries DROP COLUMN locale, DROP COLUMN flag_emoji;
ALTER TABLE language_marketplace_entries ADD COLUMN locale VARCHAR(20), ADD COLUMN flag_emoji VARCHAR(8);

-- A signed approved release is authoritative evidence. Every approved release
-- must agree; absent, invalid, or conflicting evidence requires explicit repair.
DO $$
DECLARE candidate RECORD; evidence RECORD;
BEGIN
    FOR candidate IN SELECT id FROM language_marketplace_entries LOOP
        SELECT count(*) AS releases,
               count(DISTINCT (manifest->>'locale', manifest->>'flagEmoji')) AS pairs,
               bool_and(attestation_key_id IS NOT NULL AND attestation_signature IS NOT NULL
                   AND jsonb_typeof(manifest->'locale') = 'string'
                   AND jsonb_typeof(manifest->'flagEmoji') = 'string'
                   AND (manifest->>'locale') ~ '^[a-z]{2,3}(?:-[A-Z]{2})?$'
                   AND char_length(manifest->>'flagEmoji') = 2
                   AND ascii(substr(manifest->>'flagEmoji', 1, 1)) BETWEEN 127462 AND 127487
                   AND ascii(substr(manifest->>'flagEmoji', 2, 1)) BETWEEN 127462 AND 127487) AS valid,
               min(manifest->>'locale') AS locale, min(manifest->>'flagEmoji') AS flag
          INTO evidence FROM language_marketplace_releases
         WHERE language_marketplace_entry_id = candidate.id AND status = 'approved';
        IF evidence.releases = 0 OR evidence.pairs <> 1 OR evidence.valid IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace Language metadata recovery required: each entry needs unanimous valid signed approved manifest locale/flag evidence before applying 00012; no data changed';
        END IF;
        UPDATE language_marketplace_entries SET locale = evidence.locale, flag_emoji = evidence.flag WHERE id = candidate.id;
    END LOOP;
END $$;
ALTER TABLE language_marketplace_entries ALTER COLUMN locale SET NOT NULL, ALTER COLUMN flag_emoji SET NOT NULL,
    ADD CONSTRAINT language_marketplace_entries_locale_shape CHECK (locale ~ '^[a-z]{2,3}(?:-[A-Z]{2})?$'),
    ADD CONSTRAINT language_marketplace_entries_flag_shape CHECK (char_length(flag_emoji) = 2
        AND ascii(substr(flag_emoji, 1, 1)) BETWEEN 127462 AND 127487
        AND ascii(substr(flag_emoji, 2, 1)) BETWEEN 127462 AND 127487);
ALTER TABLE plugin_marketplace_entries ADD CONSTRAINT plugin_marketplace_entries_key_length CHECK (char_length(plugin_key) <= 64);
ALTER TABLE theme_marketplace_entries ADD CONSTRAINT theme_marketplace_entries_key_length CHECK (char_length(theme_key) <= 64);
ALTER TABLE language_marketplace_entries ADD CONSTRAINT language_marketplace_entries_key_length CHECK (char_length(language_key) <= 64);
ALTER TABLE plugin_marketplace_entries ADD CONSTRAINT plugin_marketplace_entries_route_identity CHECK (slug NOT IN ('submissions', 'submission-access'));
ALTER TABLE theme_marketplace_entries ADD CONSTRAINT theme_marketplace_entries_route_identity CHECK (slug NOT IN ('submissions', 'submission-access'));
ALTER TABLE language_marketplace_entries ADD CONSTRAINT language_marketplace_entries_route_identity CHECK (slug NOT IN ('submissions', 'submission-access'));

CREATE OR REPLACE FUNCTION validate_language_marketplace_release() RETURNS TRIGGER
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public AS $$
DECLARE entry language_marketplace_entries%ROWTYPE;
BEGIN
    SELECT * INTO entry FROM language_marketplace_entries WHERE id = NEW.language_marketplace_entry_id;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace Language was not found'; END IF;
    IF NEW.manifest->>'key' IS DISTINCT FROM entry.language_key
       OR NEW.manifest->>'version' IS DISTINCT FROM NEW.version
       OR NEW.manifest->>'locale' IS DISTINCT FROM entry.locale
       OR NEW.manifest->>'flagEmoji' IS DISTINCT FROM entry.flag_emoji THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Marketplace Language release manifest identity does not match';
    END IF;
    RETURN NEW;
END $$;

-- Context comes from the publisher database owner, never from submission input.
-- VOLATILE gives each fenced check current visibility after a waiting lock.
CREATE FUNCTION marketplace_current_authority(require_submitter BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE uid TEXT := current_setting('app.user_id', true);
        nid TEXT := current_setting('app.network_id', true);
        sid TEXT := current_setting('app.site_id', true);
        member_key TEXT := current_setting('app.marketplace_submitter_member_type_key', true);
        requester RECORD;
BEGIN
    IF uid IS NULL OR nid IS NULL OR sid IS NULL
       OR uid !~ '^[1-9][0-9]{0,18}$' OR nid !~ '^[1-9][0-9]{0,18}$' OR sid !~ '^[1-9][0-9]{0,18}$'
       OR (length(uid) = 19 AND uid > '9223372036854775807')
       OR (length(nid) = 19 AND nid > '9223372036854775807')
       OR (length(sid) = 19 AND sid > '9223372036854775807') THEN RETURN FALSE; END IF;
    IF require_submitter AND (member_key IS NULL OR length(member_key) > 100
       OR member_key !~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$') THEN RETURN FALSE; END IF;

    -- Acquire Core's global policy fence before hierarchy locks, matching
    -- Network writers. Account/requester fencing remains Core-owned.
    SELECT * INTO requester FROM lock_current_requester(uid::BIGINT, nid::BIGINT, sid::BIGINT);
    IF NOT FOUND THEN RETURN FALSE; END IF;
    PERFORM pg_advisory_xact_lock_shared(1095649614, 1);
    IF require_submitter THEN
        PERFORM pg_advisory_xact_lock_shared(hashtextextended('member-type:' || member_key, 0));
    END IF;
    PERFORM 1 FROM networks WHERE id = nid::BIGINT AND status = 'active' FOR SHARE;
    IF NOT FOUND THEN RETURN FALSE; END IF;
    PERFORM 1 FROM sites WHERE id = sid::BIGINT AND network_id = nid::BIGINT AND status IN ('public', 'private') FOR SHARE;
    IF NOT FOUND THEN RETURN FALSE; END IF;
    IF NOT require_submitter THEN RETURN app_is_platform_admin() AND requester.platform_admin; END IF;
    RETURN EXISTS (SELECT 1 FROM effective_network_membership(nid::BIGINT, uid::BIGINT) AS membership
        WHERE membership.membership_status = 'active' AND membership.member_type_key = member_key
          AND effective_member_type_id(nid::BIGINT, membership.member_type_key) IS NOT NULL);
END $$;

CREATE FUNCTION marketplace_owner_authority(candidate_owner BIGINT) RETURNS BOOLEAN
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
    SELECT candidate_owner::TEXT = current_setting('app.user_id', true) AND marketplace_current_authority(TRUE);
$$;

-- Public directory projection is deliberately only a label; users RLS stays intact.
CREATE FUNCTION marketplace_publisher_name(candidate_owner BIGINT) RETURNS TEXT
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM plugin_marketplace_entries WHERE owner_user_id = candidate_owner AND status = 'published')
       OR EXISTS (SELECT 1 FROM theme_marketplace_entries WHERE owner_user_id = candidate_owner AND status = 'published')
       OR EXISTS (SELECT 1 FROM language_marketplace_entries WHERE owner_user_id = candidate_owner AND status = 'published')
       OR marketplace_owner_authority(candidate_owner) OR marketplace_current_authority(FALSE) THEN
        RETURN (SELECT display_name FROM users WHERE id = candidate_owner);
    END IF;
    RETURN NULL;
END $$;

CREATE FUNCTION marketplace_enforce_entry_update() RETURNS TRIGGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE has_submission BOOLEAN;
BEGIN
    IF marketplace_current_authority(FALSE) THEN RETURN NEW; END IF;
    IF NOT marketplace_owner_authority(OLD.owner_user_id)
       OR (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
       OR NOT ((OLD.status IN ('draft', 'rejected', 'pending_review') AND NEW.status = 'pending_review')
            OR (OLD.status = 'published' AND NEW.status = 'published')) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Marketplace owner update is not permitted';
    END IF;
    IF NEW.status = 'pending_review' THEN
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE %I = $1 AND status = ''submitted'' AND submitted_by_user_id = $2)',
            TG_ARGV[0] || '_marketplace_releases', TG_ARGV[0] || '_marketplace_entry_id')
            INTO has_submission USING OLD.id, OLD.owner_user_id;
        IF NOT has_submission THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Marketplace owner update requires a submitted release';
        END IF;
    END IF;
    RETURN NEW;
END $$;

DO $$
DECLARE kind TEXT; entries TEXT; releases TEXT; dependencies TEXT; entry_id TEXT; release_id TEXT;
BEGIN
    FOREACH kind IN ARRAY ARRAY['plugin', 'theme', 'language'] LOOP
        entries := kind || '_marketplace_entries'; releases := kind || '_marketplace_releases';
        dependencies := kind || '_marketplace_release_dependencies';
        entry_id := kind || '_marketplace_entry_id'; release_id := kind || '_marketplace_release_id';
        EXECUTE format('DROP POLICY %I ON %I', entries || '_platform', entries);
        EXECUTE format('DROP POLICY %I ON %I', releases || '_platform', releases);
        EXECUTE format('DROP POLICY %I ON %I', dependencies || '_platform', dependencies);
        EXECUTE format('DROP POLICY %I ON %I', releases || '_public_read', releases);
        EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (marketplace_current_authority(FALSE)) WITH CHECK (marketplace_current_authority(FALSE))', entries || '_platform', entries);
        EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (marketplace_current_authority(FALSE)) WITH CHECK (marketplace_current_authority(FALSE))', releases || '_platform', releases);
        EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (marketplace_current_authority(FALSE)) WITH CHECK (marketplace_current_authority(FALSE))', dependencies || '_platform', dependencies);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (status = ''approved'' AND EXISTS (SELECT 1 FROM %I AS entry WHERE entry.id = %I AND entry.status = ''published''))', releases || '_public_read', releases, entries, entry_id);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (marketplace_owner_authority(owner_user_id))', entries || '_owner_read', entries);
        EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (status = ''draft'' AND marketplace_owner_authority(owner_user_id))', entries || '_owner_create', entries);
        EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING (status <> ''suspended'' AND marketplace_owner_authority(owner_user_id)) WITH CHECK (status <> ''suspended'' AND marketplace_owner_authority(owner_user_id))', entries || '_owner_submit', entries);
        EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION marketplace_enforce_entry_update(%L)', entries || '_owner_guard', entries, kind);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (EXISTS (SELECT 1 FROM %I AS entry WHERE entry.id = %I AND marketplace_owner_authority(entry.owner_user_id)))', releases || '_owner_read', releases, entries, entry_id);
        EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (status = ''submitted'' AND source_provider = ''upload'' AND source_reference IS NULL AND review_note IS NULL AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL AND submitted_by_user_id::TEXT = current_setting(''app.user_id'', true) AND EXISTS (SELECT 1 FROM %I AS entry WHERE entry.id = %I AND entry.status <> ''suspended'' AND marketplace_owner_authority(entry.owner_user_id)))', releases || '_owner_submit', releases, entries, entry_id);
        EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (EXISTS (SELECT 1 FROM %I AS release JOIN %I AS entry ON entry.id = release.%I WHERE release.id = %I AND (marketplace_owner_authority(entry.owner_user_id) OR (release.status = ''approved'' AND entry.status = ''published''))))', dependencies || '_read', dependencies, releases, entries, entry_id, release_id);
        EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM %I AS release JOIN %I AS entry ON entry.id = release.%I WHERE release.id = %I AND release.status = ''submitted'' AND release.submitted_by_user_id::TEXT = current_setting(''app.user_id'', true) AND marketplace_owner_authority(entry.owner_user_id) AND EXISTS (SELECT 1 FROM jsonb_array_elements(release.manifest->''dependencies'') AS dependency WHERE dependency->>''key'' = %I AND dependency->>''version'' = version_requirement)))', dependencies || '_owner_submit', dependencies, releases, entries, entry_id, release_id, 'dependency_' || kind || '_key');
    END LOOP;
END $$;

REVOKE ALL ON FUNCTION marketplace_current_authority(BOOLEAN), marketplace_owner_authority(BIGINT), marketplace_publisher_name(BIGINT), marketplace_enforce_entry_update() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketplace_current_authority(BOOLEAN), marketplace_owner_authority(BIGINT), marketplace_publisher_name(BIGINT) TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00012_marketplace_publisher_authority is an irreversible data and authorization cutover'; END $$;
