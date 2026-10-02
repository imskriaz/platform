-- +migrate Up
-- Match the published Plugin command UUID contract (versions 1 through 8).
ALTER TABLE plugin_operation_command DROP CONSTRAINT plugin_operation_command_command_key_check;
ALTER TABLE plugin_operation_command ADD CONSTRAINT plugin_operation_command_command_key_check
  CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$');

-- +migrate Down
ALTER TABLE plugin_operation_command DROP CONSTRAINT plugin_operation_command_command_key_check;
ALTER TABLE plugin_operation_command ADD CONSTRAINT plugin_operation_command_command_key_check
  CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$');
