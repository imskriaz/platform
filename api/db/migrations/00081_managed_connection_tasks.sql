-- +migrate Up
-- Managed attempts reuse the durable Task queue, requester FK, lease and retention.
ALTER TABLE background_tasks DROP CONSTRAINT background_tasks_plugin_authority_check;
ALTER TABLE background_tasks ADD CONSTRAINT background_tasks_plugin_authority_check CHECK (
 CASE WHEN task_type NOT IN ('plugins.dispatch','channels.connect') THEN
  plugin_origin IS NULL AND plugin_owner_key IS NULL AND plugin_version IS NULL
  AND plugin_generation IS NULL AND plugin_task_key IS NULL AND plugin_requester_user_id IS NULL
 WHEN plugin_origin IS NULL THEN
  task_type='plugins.dispatch' AND status='failed' AND last_error_code='plugin_authority_missing'
  AND plugin_owner_key IS NULL AND plugin_version IS NULL AND plugin_generation IS NULL
  AND plugin_task_key IS NULL AND plugin_requester_user_id IS NULL
 ELSE COALESCE(plugin_origin IN ('requester','scheduled')
  AND plugin_owner_key ~ '^[a-z][a-z0-9_-]{0,63}$'
  AND plugin_version ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$' AND plugin_generation>0
  AND plugin_task_key ~ '^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$'
  AND left(plugin_task_key,length(plugin_owner_key)+1)=plugin_owner_key || '.'
  AND (plugin_origin='requester' OR plugin_requester_user_id IS NULL)
  AND (task_type<>'channels.connect' OR (plugin_origin='requester' AND site_id IS NULL
   AND queue_key='connections' AND max_attempts=1)),FALSE) END);
CREATE OR REPLACE FUNCTION enforce_plugin_task_authority_insert() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF NEW.task_type IN ('plugins.dispatch','channels.connect') AND (NEW.plugin_origin IS NULL
  OR (NEW.plugin_origin='requester' AND NEW.plugin_requester_user_id IS NULL)) THEN
  RAISE EXCEPTION 'Plugin Task authority required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE INDEX background_tasks_connection_scope_idx ON background_tasks
 (plugin_owner_key, network_id, (payload->>'providerKey'), id DESC)
 WHERE task_type='channels.connect';
-- +migrate Down
DO $$ BEGIN
 RAISE EXCEPTION '00081_managed_connection_tasks is an irreversible security cutover';
END $$;
