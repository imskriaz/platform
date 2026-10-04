-- +migrate Up
-- Frozen confirmations are an append-only part of accepted submissions. Older
-- submissions cannot be backfilled from today's mutable Form configuration.
CREATE TABLE form_submission_receipt (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    form_id BIGINT NOT NULL,
    submission_key UUID NOT NULL,
    owner_user_id BIGINT NOT NULL,
    request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[a-f0-9]{64}$'),
    submitted_revision CHAR(43) NOT NULL CHECK (submitted_revision ~ '^[A-Za-z0-9_-]{43}$'),
    confirmation JSONB NOT NULL CHECK (COALESCE((
        jsonb_typeof(confirmation) = 'object'
        AND confirmation->>'type' IN ('message', 'page', 'redirect')
        AND jsonb_typeof(confirmation->'message') = 'string'
        AND length(confirmation->>'message') BETWEEN 0 AND 4000
        AND octet_length(confirmation::TEXT) <= 30000
        AND confirmation - ARRAY['type','message','page','url'] = '{}'::JSONB
        AND ((confirmation->>'type' = 'message' AND NOT confirmation ? 'page' AND NOT confirmation ? 'url')
          OR (confirmation->>'type' = 'page' AND jsonb_typeof(confirmation->'page') = 'string'
              AND length(confirmation->>'page') BETWEEN 1 AND 500 AND NOT confirmation ? 'url')
          OR (confirmation->>'type' = 'redirect' AND jsonb_typeof(confirmation->'url') = 'string'
              AND length(confirmation->>'url') BETWEEN 1 AND 2000 AND NOT confirmation ? 'page'))
    ), false)),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (network_id, site_id, form_id, submission_key),
    FOREIGN KEY (form_id, network_id, site_id) REFERENCES form(id, network_id, site_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    FOREIGN KEY (network_id, owner_user_id) REFERENCES user_data(network_id, membership_user_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
ALTER TABLE form_submission_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_submission_receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY form_submission_receipt_read ON form_submission_receipt FOR SELECT
    USING (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(owner_user_id));
CREATE POLICY form_submission_receipt_insert ON form_submission_receipt FOR INSERT
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(owner_user_id));
CREATE TRIGGER form_submission_receipt_append_only BEFORE UPDATE OR DELETE ON form_submission_receipt
    FOR EACH ROW EXECUTE FUNCTION reject_form_data_mutation();
GRANT SELECT, INSERT ON form_submission_receipt TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00087_form_submission_receipts is an irreversible submission receipt migration'; END $$;
