-- +migrate Up
-- 00076 is immutable. Correct the semver and owner-operation checks with a
-- forward migration so already-applied databases remain verifiable.
ALTER TABLE plugin_operation_command
    DROP CONSTRAINT plugin_operation_command_owner_version_check,
    DROP CONSTRAINT plugin_operation_command_operation_key_check;
ALTER TABLE plugin_operation_command
    ADD CONSTRAINT plugin_operation_command_owner_version_check
      CHECK (owner_version ~ '^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$'),
    ADD CONSTRAINT plugin_operation_command_operation_key_check
      CHECK (operation_key ~ '^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$');

-- +migrate Down
ALTER TABLE plugin_operation_command
    DROP CONSTRAINT plugin_operation_command_owner_version_check,
    DROP CONSTRAINT plugin_operation_command_operation_key_check;
ALTER TABLE plugin_operation_command
    ADD CONSTRAINT plugin_operation_command_owner_version_check
      CHECK (owner_version ~ '^[0-9]+\\\.[0-9]+\\\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\\\+[0-9A-Za-z.-]+)?$'),
    ADD CONSTRAINT plugin_operation_command_operation_key_check
      CHECK (operation_key ~ '^[a-z][a-z0-9_-]{0,63}\\\.[a-z][a-z0-9_-]{0,63}$');
