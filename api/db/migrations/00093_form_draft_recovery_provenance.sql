-- +migrate Up
-- Save field identity/type/occurrence ancestry without retaining a schema snapshot.
ALTER TABLE form_draft ADD COLUMN draft_provenance JSONB NOT NULL DEFAULT '{}'::JSONB
    CHECK (jsonb_typeof(draft_provenance) = 'object' AND octet_length(draft_provenance::TEXT) <= 300000);

-- +migrate Down
ALTER TABLE form_draft DROP COLUMN draft_provenance;
