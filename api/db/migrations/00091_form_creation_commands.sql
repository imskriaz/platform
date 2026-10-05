-- +migrate Up
-- One durable admission authority covers fresh Forms and saved-definition
-- copies. The exclusive lock protects existing immutable receipts during the
-- transactional backfill; destinations and UUIDv7 deadlines remain unchanged.
LOCK TABLE form_duplication_command IN ACCESS EXCLUSIVE MODE;
DROP TRIGGER form_duplication_command_immutable ON form_duplication_command;
ALTER TABLE form_duplication_command RENAME TO form_creation_command;
ALTER TABLE form_creation_command RENAME CONSTRAINT form_duplication_command_pkey TO form_creation_command_pkey;
ALTER INDEX form_duplication_command_expiry_idx RENAME TO form_creation_command_expiry_idx;
ALTER INDEX form_duplication_command_cleanup_idx RENAME TO form_creation_command_cleanup_idx;
ALTER TABLE form_creation_command ALTER COLUMN source_form_id DROP NOT NULL;
ALTER TABLE form_creation_command ADD COLUMN command_action TEXT;
ALTER TABLE form_creation_command ADD COLUMN request_fingerprint CHAR(64);
UPDATE form_creation_command SET command_action='duplicate',
    request_fingerprint=encode(sha256(convert_to('duplicate:' || source_form_id::TEXT,'UTF8')),'hex');
ALTER TABLE form_creation_command ALTER COLUMN command_action SET NOT NULL;
ALTER TABLE form_creation_command ALTER COLUMN request_fingerprint SET NOT NULL;
ALTER TABLE form_creation_command ADD CONSTRAINT form_creation_command_action_valid CHECK (
    (command_action='create' AND source_form_id IS NULL)
    OR (command_action='duplicate' AND source_form_id IS NOT NULL)
);
ALTER TABLE form_creation_command ADD CONSTRAINT form_creation_command_fingerprint_valid
    CHECK (request_fingerprint ~ '^[a-f0-9]{64}$');
ALTER POLICY form_duplication_command_read ON form_creation_command RENAME TO form_creation_command_read;
ALTER POLICY form_duplication_command_insert ON form_creation_command RENAME TO form_creation_command_insert;
ALTER POLICY form_duplication_command_delete ON form_creation_command RENAME TO form_creation_command_delete;
ALTER POLICY form_duplication_command_expired_read ON form_creation_command RENAME TO form_creation_command_expired_read;
ALTER POLICY form_duplication_command_expired_delete ON form_creation_command RENAME TO form_creation_command_expired_delete;
CREATE TRIGGER form_creation_command_immutable BEFORE UPDATE ON form_creation_command
    FOR EACH ROW EXECUTE FUNCTION reject_form_data_mutation();
-- Remove bootstrap defaults explicitly; preserve forced RLS and owner expiry
-- policies inherited from the existing command authority.
ALTER TABLE form_creation_command FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE form_creation_command FROM app_runtime;
GRANT SELECT, INSERT, DELETE ON TABLE form_creation_command TO app_runtime;
-- Pending maintenance survives the authority rename without an old handler.
UPDATE background_tasks SET task_type='forms.creations.cleanup'
    WHERE task_type='forms.duplication.cleanup' AND status IN ('pending','running');

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00091_form_creation_commands is an irreversible Forms command cutover'; END $$;
