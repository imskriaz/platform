-- +migrate Up
ALTER TABLE background_tasks
    ADD COLUMN plugin_origin TEXT,
    ADD COLUMN plugin_owner_key TEXT,
    ADD COLUMN plugin_version TEXT,
    ADD COLUMN plugin_generation BIGINT,
    ADD COLUMN plugin_task_key TEXT,
    ADD COLUMN plugin_requester_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE background_tasks ADD CONSTRAINT background_tasks_plugin_authority_check CHECK (
 (task_type <> 'plugins.dispatch' AND plugin_origin IS NULL AND plugin_owner_key IS NULL AND plugin_version IS NULL AND plugin_generation IS NULL AND plugin_task_key IS NULL AND plugin_requester_user_id IS NULL)
 OR (task_type = 'plugins.dispatch' AND plugin_origin IN ('requester','scheduled') AND plugin_owner_key ~ '^[a-z][a-z0-9_-]{0,63}$' AND plugin_version ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$' AND plugin_generation > 0 AND plugin_task_key ~ '^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$' AND ((plugin_origin='requester' AND plugin_requester_user_id IS NOT NULL) OR (plugin_origin='scheduled' AND plugin_requester_user_id IS NULL)))
);
CREATE INDEX background_tasks_plugin_authority_idx ON background_tasks (plugin_origin, plugin_requester_user_id, status, available_at) WHERE task_type = 'plugins.dispatch';
-- +migrate Down
DROP INDEX background_tasks_plugin_authority_idx;
ALTER TABLE background_tasks DROP CONSTRAINT background_tasks_plugin_authority_check;
ALTER TABLE background_tasks DROP COLUMN plugin_requester_user_id, DROP COLUMN plugin_task_key, DROP COLUMN plugin_generation, DROP COLUMN plugin_version, DROP COLUMN plugin_owner_key, DROP COLUMN plugin_origin;
