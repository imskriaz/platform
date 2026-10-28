-- +migrate Up
-- Site-scoped writes cannot mutate sibling Sites. Network lifecycle operations
-- retain their explicit Network administrator authority.
DROP POLICY sites_write ON sites;
CREATE POLICY sites_write ON sites FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND (app_is_network_admin() OR app_site_matches(id)))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND (app_is_network_admin() OR app_site_matches(id)))
    );

DROP POLICY background_tasks_admin_read ON background_tasks;
CREATE POLICY background_tasks_admin_read ON background_tasks FOR SELECT
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND (app_is_network_admin() OR app_site_matches(site_id)))
    );

DROP POLICY background_task_attempts_admin_read ON background_task_attempts;
CREATE POLICY background_task_attempts_admin_read ON background_task_attempts FOR SELECT
    USING (
        app_is_platform_admin()
        OR EXISTS (
            SELECT 1 FROM background_tasks AS task
            WHERE task.id = background_task_attempts.task_id
              AND app_network_matches(task.network_id)
              AND (app_is_network_admin() OR app_site_matches(task.site_id))
        )
    );

-- Global, Network and Site producers must keep the exact admitted scope;
-- workers retain the separate policy that owns cross-tenant orchestration.
DROP POLICY background_tasks_producer_insert ON background_tasks;
CREATE POLICY background_tasks_producer_insert ON background_tasks FOR INSERT
    WITH CHECK (
        app_is_task_producer()
        AND network_id::TEXT IS NOT DISTINCT FROM NULLIF(current_setting('app.network_id', TRUE), '')
        AND site_id::TEXT IS NOT DISTINCT FROM NULLIF(current_setting('app.site_id', TRUE), '')
    );

-- +migrate Down
DROP POLICY sites_write ON sites;
CREATE POLICY sites_write ON sites FOR ALL
    USING (app_is_platform_admin() OR app_network_matches(network_id))
    WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id));

DROP POLICY background_tasks_admin_read ON background_tasks;
CREATE POLICY background_tasks_admin_read ON background_tasks FOR SELECT
    USING (app_is_platform_admin() OR (network_id IS NOT NULL AND app_network_matches(network_id)));

DROP POLICY background_task_attempts_admin_read ON background_task_attempts;
CREATE POLICY background_task_attempts_admin_read ON background_task_attempts FOR SELECT
    USING (app_is_platform_admin() OR EXISTS (
        SELECT 1 FROM background_tasks AS task
        WHERE task.id = background_task_attempts.task_id
          AND task.network_id IS NOT NULL AND app_network_matches(task.network_id)
    ));

DROP POLICY background_tasks_producer_insert ON background_tasks;
CREATE POLICY background_tasks_producer_insert ON background_tasks FOR INSERT
    WITH CHECK (app_is_task_producer() AND (network_id IS NULL OR app_network_matches(network_id)));
