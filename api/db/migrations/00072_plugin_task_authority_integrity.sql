-- +migrate Up
UPDATE plugin_task_schedule_cursors SET task_index=0;
ALTER TABLE plugin_task_schedule_cursors ADD COLUMN plugin_version TEXT,
 ADD COLUMN plugin_generation BIGINT,
 ADD CONSTRAINT plugin_task_schedule_cursor_release_check CHECK (
  (plugin_version IS NULL AND plugin_generation IS NULL AND task_index=0)
  OR COALESCE(plugin_version ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$' AND plugin_generation>0,FALSE));
ALTER TABLE background_tasks DROP CONSTRAINT background_tasks_plugin_authority_check;
UPDATE background_tasks SET status='failed', lease_token=NULL, lease_expires_at=NULL,
  last_error_code='plugin_authority_missing', plugin_origin=NULL,plugin_owner_key=NULL,
  plugin_version=NULL,plugin_generation=NULL,plugin_task_key=NULL,plugin_requester_user_id=NULL
WHERE task_type='plugins.dispatch' AND (plugin_origin IS NULL OR plugin_owner_key IS NULL
  OR plugin_version IS NULL OR plugin_generation IS NULL OR plugin_task_key IS NULL);
ALTER TABLE background_tasks ADD CONSTRAINT background_tasks_plugin_authority_check CHECK (
 CASE WHEN task_type <> 'plugins.dispatch' THEN
  plugin_origin IS NULL AND plugin_owner_key IS NULL AND plugin_version IS NULL
  AND plugin_generation IS NULL AND plugin_task_key IS NULL AND plugin_requester_user_id IS NULL
 WHEN plugin_origin IS NULL THEN
  status='failed' AND last_error_code='plugin_authority_missing' AND plugin_owner_key IS NULL
  AND plugin_version IS NULL AND plugin_generation IS NULL AND plugin_task_key IS NULL AND plugin_requester_user_id IS NULL
 ELSE COALESCE(plugin_origin IN ('requester','scheduled') AND plugin_owner_key ~ '^[a-z][a-z0-9_-]{0,63}$'
  AND plugin_version ~ '^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$' AND plugin_generation > 0
  AND plugin_task_key ~ '^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$'
  AND left(plugin_task_key,length(plugin_owner_key)+1)=plugin_owner_key || '.'
  AND (plugin_origin='requester' OR plugin_requester_user_id IS NULL), FALSE) END);
CREATE FUNCTION enforce_plugin_task_authority_insert() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF NEW.task_type='plugins.dispatch' AND (NEW.plugin_origin IS NULL
  OR (NEW.plugin_origin='requester' AND NEW.plugin_requester_user_id IS NULL)) THEN
  RAISE EXCEPTION 'Plugin Task authority required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER background_tasks_plugin_authority_insert BEFORE INSERT ON background_tasks
 FOR EACH ROW EXECUTE FUNCTION enforce_plugin_task_authority_insert();
-- Shared readers hold policy and requester fences through each effect. Writers
-- take matching exclusive locks, including newly inserted overrides/memberships.
CREATE FUNCTION fence_plugin_task_policy_mutation() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('plugin-task-policy',0));
 RETURN NULL;
END $$;
CREATE TRIGGER plugin_task_roles_fence BEFORE INSERT OR UPDATE OR DELETE ON roles
 FOR EACH STATEMENT EXECUTE FUNCTION fence_plugin_task_policy_mutation();
CREATE TRIGGER plugin_task_capabilities_fence BEFORE INSERT OR UPDATE OR DELETE ON role_capabilities
 FOR EACH STATEMENT EXECUTE FUNCTION fence_plugin_task_policy_mutation();
CREATE TRIGGER plugin_task_hierarchy_fence BEFORE UPDATE OR DELETE ON networks
 FOR EACH STATEMENT EXECUTE FUNCTION fence_plugin_task_policy_mutation();
CREATE FUNCTION fence_plugin_task_requester_mutation() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE old_user BIGINT; new_user BIGINT; candidate BIGINT;
BEGIN
 IF TG_TABLE_NAME='user_data' THEN
  IF TG_OP <> 'INSERT' AND OLD.record_type='membership' THEN old_user=OLD.user_id; END IF;
  IF TG_OP <> 'DELETE' AND NEW.record_type='membership' THEN new_user=NEW.user_id; END IF;
 ELSE
  IF TG_OP <> 'INSERT' THEN old_user=OLD.user_id; END IF;
  IF TG_OP <> 'DELETE' THEN new_user=NEW.user_id; END IF;
 END IF;
 FOR candidate IN SELECT DISTINCT value FROM unnest(ARRAY[old_user,new_user]) value WHERE value IS NOT NULL ORDER BY value LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('plugin-task-requester:' || candidate::TEXT,0));
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plugin_task_assignment_fence BEFORE INSERT OR UPDATE OR DELETE ON role_assignments
 FOR EACH ROW EXECUTE FUNCTION fence_plugin_task_requester_mutation();
CREATE TRIGGER plugin_task_membership_fence BEFORE INSERT OR UPDATE OR DELETE ON user_data
 FOR EACH ROW EXECUTE FUNCTION fence_plugin_task_requester_mutation();
CREATE TRIGGER plugin_task_membership_source_fence BEFORE INSERT OR UPDATE OR DELETE ON user_memberships
 FOR EACH ROW EXECUTE FUNCTION fence_plugin_task_requester_mutation();
CREATE FUNCTION lock_current_requester(candidate_user BIGINT, candidate_network BIGINT, candidate_site BIGINT)
RETURNS TABLE(platform_admin BOOLEAN, network_admin BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET row_security=off AS $$
DECLARE account RECORD; membership RECORD;
 current_user_id TEXT=NULLIF(current_setting('app.user_id',true),'');
 current_network_id TEXT=NULLIF(current_setting('app.network_id',true),'');
 current_site_id TEXT=NULLIF(current_setting('app.site_id',true),'');
BEGIN
 IF candidate_user IS NULL OR candidate_user<=0 OR candidate_network<=0 OR candidate_site<=0
   OR (candidate_site IS NOT NULL AND candidate_network IS NULL)
   OR current_user_id IS NULL OR current_user_id !~ '^[1-9][0-9]{0,18}$'
   OR (current_network_id IS NOT NULL AND current_network_id !~ '^[1-9][0-9]{0,18}$')
   OR (current_site_id IS NOT NULL AND current_site_id !~ '^[1-9][0-9]{0,18}$') THEN
  RAISE EXCEPTION 'Requester scope invalid' USING ERRCODE='42501';
 END IF;
 IF current_user_id::NUMERIC>9223372036854775807 OR current_network_id::NUMERIC>9223372036854775807 OR current_site_id::NUMERIC>9223372036854775807 THEN
  RAISE EXCEPTION 'Requester scope invalid' USING ERRCODE='42501';
 END IF;
 IF current_user_id::BIGINT IS DISTINCT FROM candidate_user
   OR current_network_id::BIGINT IS DISTINCT FROM candidate_network
   OR current_site_id::BIGINT IS DISTINCT FROM candidate_site THEN
  RAISE EXCEPTION 'Requester scope invalid' USING ERRCODE='42501';
 END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('plugin-task-policy',0));
 SELECT users.is_platform_admin INTO account FROM public.users WHERE id=candidate_user AND status='active' FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 IF candidate_network IS NULL THEN
  IF account.is_platform_admin THEN RETURN QUERY SELECT TRUE,FALSE; END IF;
  RETURN;
 END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('plugin-task-requester:' || candidate_user::TEXT,0));
 SELECT * INTO membership FROM public.effective_network_membership(candidate_network,candidate_user);
 IF NOT account.is_platform_admin THEN
  IF membership.membership_status IS DISTINCT FROM 'active' THEN RETURN; END IF;
 END IF;
 RETURN QUERY SELECT account.is_platform_admin::BOOLEAN,
   COALESCE(membership.membership_status='active' AND membership.network_role='network_admin',FALSE);
END $$;
REVOKE ALL ON FUNCTION lock_current_requester(BIGINT,BIGINT,BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_plugin_task_authority_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION fence_plugin_task_policy_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION fence_plugin_task_requester_mutation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_current_requester(BIGINT,BIGINT,BIGINT) TO app_runtime;
-- +migrate Down
DO $$ BEGIN
 RAISE EXCEPTION '00072_plugin_task_authority_integrity is an irreversible security cutover';
END $$;
