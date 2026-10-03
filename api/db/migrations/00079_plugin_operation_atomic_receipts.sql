-- +migrate Up
-- Existing commands require explicit recovery review before this clean cutover.
-- Never erase an uncertain command or manufacture authorization witnesses.
LOCK TABLE plugin_operation_command IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
-- +migrate StatementBegin
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM plugin_operation_command) THEN
    RAISE EXCEPTION 'Plugin operation cutover requires an empty reviewed command ledger; preserve unresolved commands and stop old writers before retrying migration';
  END IF;
END;
$$;
-- +migrate StatementEnd
ALTER TABLE plugin_operation_command
  ADD COLUMN capability_witnesses JSONB NOT NULL,
  ADD COLUMN record_witnesses JSONB NOT NULL;
ALTER TABLE plugin_operation_command DROP CONSTRAINT plugin_operation_command_command_key_check;
ALTER TABLE plugin_operation_command ADD CONSTRAINT plugin_operation_command_command_key_check
  CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$');
ALTER TABLE plugin_operation_command ADD CONSTRAINT plugin_operation_command_evidence_check
  CHECK (jsonb_typeof(capability_witnesses)='array' AND jsonb_array_length(capability_witnesses)<=128
    AND jsonb_typeof(record_witnesses)='array' AND jsonb_array_length(record_witnesses)<=128
    AND octet_length(jsonb_build_object('result',result,'capabilities',capability_witnesses,'records',record_witnesses)::TEXT)<=65536);

-- +migrate Down
ALTER TABLE plugin_operation_command DROP CONSTRAINT plugin_operation_command_evidence_check;
ALTER TABLE plugin_operation_command DROP COLUMN record_witnesses, DROP COLUMN capability_witnesses;
ALTER TABLE plugin_operation_command DROP CONSTRAINT plugin_operation_command_command_key_check;
ALTER TABLE plugin_operation_command ADD CONSTRAINT plugin_operation_command_command_key_check
  CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$');
