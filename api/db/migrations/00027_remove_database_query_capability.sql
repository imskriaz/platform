-- +migrate Up
DELETE FROM role_capabilities
WHERE capability_key = 'core.database'
  AND capability_action = 'query';

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00027_remove_database_query_capability is an irreversible security boundary';
END $$;
