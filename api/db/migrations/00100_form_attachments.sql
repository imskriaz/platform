-- +migrate Up
-- Private Forms metadata; bytes use the existing Core object store in a private root.
CREATE TABLE form_attachment (
    id UUID PRIMARY KEY CHECK (id::TEXT ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    form_id BIGINT NOT NULL,
    owner_user_id BIGINT NOT NULL,
    field_id BIGINT NOT NULL CHECK (field_id > 0),
    field_key TEXT NOT NULL CHECK (length(field_key) BETWEEN 1 AND 100 AND field_key ~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$'),
    occurrence_path UUID[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(occurrence_path) <= 4 AND array_position(occurrence_path, NULL) IS NULL),
    schema_revision CHAR(43) NOT NULL CHECK (schema_revision ~ '^[A-Za-z0-9_-]{43}$'),
    request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[a-f0-9]{64}$'),
    object_key TEXT NOT NULL UNIQUE CHECK (object_key ~ ('^' || network_id::TEXT || '/' || site_id::TEXT || '/[0-9]{4}/(0[1-9]|1[0-2])/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
    file_name TEXT CHECK (length(file_name) BETWEEN 1 AND 255),
    mime_type TEXT CHECK (length(mime_type) BETWEEN 1 AND 150),
    size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 1 AND 33554432),
    checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[a-f0-9]{64}$'),
    state TEXT NOT NULL DEFAULT 'staged' CHECK (state IN ('staged', 'ready', 'claimed', 'purging', 'purged')),
    submission_key UUID,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (form_id, network_id, site_id) REFERENCES form(id, network_id, site_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    FOREIGN KEY (network_id, owner_user_id) REFERENCES user_data(network_id, membership_user_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    FOREIGN KEY (network_id, site_id, form_id, submission_key)
        REFERENCES form_submission_receipt(network_id, site_id, form_id, submission_key) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CHECK ((state = 'claimed' AND submission_key IS NOT NULL) OR state <> 'claimed'),
    CHECK (state NOT IN ('staged', 'ready') OR submission_key IS NULL),
    CHECK ((state = 'purged' AND file_name IS NULL AND mime_type IS NULL)
      OR (state <> 'purged' AND file_name IS NOT NULL AND mime_type IS NOT NULL))
);
CREATE INDEX form_attachment_owner_pending_idx ON form_attachment(network_id, site_id, owner_user_id, expires_at)
    WHERE state <> 'claimed';
CREATE INDEX form_attachment_recovery_idx ON form_attachment(state, updated_at, id) WHERE state IN ('staged', 'ready', 'purging', 'purged');
CREATE INDEX form_attachment_response_idx ON form_attachment(network_id, site_id, form_id, submission_key) WHERE submission_key IS NOT NULL;
ALTER TABLE form_attachment ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_attachment FORCE ROW LEVEL SECURITY;
CREATE POLICY form_attachment_read ON form_attachment FOR SELECT USING (
    app_is_task_worker() OR (app_network_matches(network_id) AND app_site_matches(site_id)
      AND (app_user_matches(owner_user_id) OR app_is_platform_admin() OR app_is_network_admin() OR app_is_site_admin()))
);
CREATE POLICY form_attachment_insert ON form_attachment FOR INSERT WITH CHECK (
    app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(owner_user_id) AND state = 'staged' AND submission_key IS NULL
);
CREATE POLICY form_attachment_update ON form_attachment FOR UPDATE USING (
    app_is_task_worker() OR (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(owner_user_id))
) WITH CHECK (
    app_is_task_worker() OR (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(owner_user_id))
);
CREATE POLICY form_attachment_delete ON form_attachment FOR DELETE USING (app_is_task_worker() AND state = 'purged' AND expires_at <= clock_timestamp());
REVOKE ALL ON form_attachment FROM PUBLIC, app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON form_attachment TO app_runtime;

CREATE FUNCTION guard_form_attachment() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
      IF NEW.state <> 'staged' OR NEW.expires_at <= clock_timestamp()
         OR NEW.expires_at > clock_timestamp() + INTERVAL '30 days 30 seconds'
         OR NEW.expires_at IS DISTINCT FROM to_timestamp((('x' || replace(substr(NEW.id::TEXT, 1, 13), '-', ''))::bit(48)::bigint)::double precision / 1000) + INTERVAL '30 days'
         OR NOT EXISTS (SELECT 1 FROM public.fields AS field JOIN public.form AS source ON source.field_group_id = field.root_group_id
           WHERE source.id = NEW.form_id AND source.network_id = NEW.network_id AND source.site_id = NEW.site_id
             AND source.status = 'published' AND field.id = NEW.field_id AND field.field_key = NEW.field_key AND field.field_type = 'file') THEN
        RAISE EXCEPTION 'Invalid private Form upload' USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END IF;
    -- Keep opaque replay identity after deletion, but discard personal filenames.
    IF OLD.state = 'purging' AND NEW.state = 'purged' AND public.app_is_task_worker()
       AND NEW.file_name IS NULL AND NEW.mime_type IS NULL
       AND (to_jsonb(NEW) - ARRAY['state','updated_at','file_name','mime_type']) IS NOT DISTINCT FROM
           (to_jsonb(OLD) - ARRAY['state','updated_at','file_name','mime_type']) THEN RETURN NEW; END IF;
    IF (to_jsonb(NEW) - ARRAY['state','submission_key','updated_at']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['state','submission_key','updated_at'])
       OR (OLD.submission_key IS NOT NULL AND NEW.submission_key IS DISTINCT FROM OLD.submission_key) THEN
      RAISE EXCEPTION 'Private attachment identity is immutable' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.state = OLD.state AND NEW.submission_key IS NOT DISTINCT FROM OLD.submission_key THEN RETURN NEW; END IF;
    IF OLD.state = 'staged' AND NEW.state = 'ready' AND NEW.submission_key IS NULL AND OLD.expires_at > clock_timestamp() THEN RETURN NEW; END IF;
    IF OLD.state = 'ready' AND NEW.state = 'claimed' AND OLD.expires_at > clock_timestamp()
       AND EXISTS (SELECT 1 FROM public.form_submission_receipt WHERE network_id = OLD.network_id AND site_id = OLD.site_id
         AND form_id = OLD.form_id AND submission_key = NEW.submission_key AND owner_user_id = OLD.owner_user_id) THEN RETURN NEW; END IF;
    IF OLD.state IN ('staged', 'ready') AND NEW.state = 'purging' AND NEW.submission_key IS NULL THEN RETURN NEW; END IF;
    IF OLD.state = 'claimed' AND NEW.state = 'purging' AND EXISTS (SELECT 1 FROM public.form_submission_lifecycle
         WHERE network_id = OLD.network_id AND site_id = OLD.site_id AND form_id = OLD.form_id
           AND submission_key = OLD.submission_key AND state = 'redacted') THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Invalid private attachment transition' USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
CREATE TRIGGER form_attachment_guard BEFORE INSERT OR UPDATE ON form_attachment FOR EACH ROW EXECUTE FUNCTION guard_form_attachment();
CREATE TRIGGER form_attachment_updated_at BEFORE UPDATE ON form_attachment FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- Redaction and retention commit purge intent atomically with answer removal.
CREATE FUNCTION purge_redacted_form_attachments() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
    UPDATE public.form_attachment SET state = 'purging'
      WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id
        AND submission_key = NEW.submission_key AND state = 'claimed';
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION purge_redacted_form_attachments() FROM PUBLIC, app_runtime;
CREATE TRIGGER form_submission_attachment_redaction AFTER UPDATE OF state ON form_submission_lifecycle
    FOR EACH ROW WHEN (NEW.state = 'redacted' AND OLD.state <> 'redacted') EXECUTE FUNCTION purge_redacted_form_attachments();

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00100_form_attachments is an irreversible private storage lifecycle migration'; END $$;
