-- +migrate Up
-- Bootstrap defaults may grant mutation privileges to newly created tables.
-- Receipts expose only owner-scoped reads and append-only inserts at runtime.
REVOKE ALL ON TABLE form_submission_receipt FROM app_runtime;
GRANT SELECT, INSERT ON TABLE form_submission_receipt TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00088_form_submission_receipt_privileges is an irreversible receipt protection migration'; END $$;
