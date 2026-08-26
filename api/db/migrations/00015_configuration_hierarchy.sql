-- +migrate Up
-- Runtime configuration may read immutable Plugin and channel definitions from
-- the current Network's ancestor chain. Existing write policies remain exact-scope.

CREATE POLICY plugins_ancestor_read ON plugins FOR SELECT
    USING (
        network_id IS NOT NULL
        AND app_network_ancestor_matches(network_id)
    );

CREATE POLICY themes_ancestor_read ON themes FOR SELECT
    USING (
        network_id IS NOT NULL
        AND app_network_ancestor_matches(network_id)
    );

CREATE POLICY languages_ancestor_read ON languages FOR SELECT
    USING (
        network_id IS NOT NULL
        AND app_network_ancestor_matches(network_id)
    );

DROP POLICY networks_read ON networks;
CREATE POLICY networks_read ON networks FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(id)
        OR app_network_ancestor_matches(id)
        OR app_network_scope_contains(id)
        OR app_user_network_member(id)
    );

CREATE POLICY channels_network_ancestor_read ON channels FOR SELECT
    USING (
        network_id IS NOT NULL
        AND app_network_ancestor_matches(network_id)
        AND (app_is_network_admin() OR app_is_notification_delivery())
    );

CREATE POLICY channel_meta_network_ancestor_read ON channel_meta FOR SELECT
    USING (
        (app_is_network_admin() OR app_is_notification_delivery())
        AND EXISTS (
            SELECT 1
            FROM channels AS channel
            WHERE channel.id = channel_meta.channel_id
              AND channel.network_id IS NOT NULL
              AND app_network_ancestor_matches(channel.network_id)
        )
    );

-- One authority for Plugin-backed configuration. The nearest Network row
-- wins; the Platform row is used only when the Network lineage has no row.
CREATE FUNCTION effective_network_plugin_status(
    target_network_id BIGINT,
    target_plugin_key VARCHAR(100)
)
RETURNS VARCHAR(30)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH ancestors AS (
        SELECT network_id, depth
        FROM network_ancestor_chain(target_network_id)
    )
    SELECT plugin.status
    FROM plugins AS plugin
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id = plugin.network_id
    WHERE plugin.plugin_key = target_plugin_key
      AND plugin.site_id IS NULL
      AND (
        ancestor.network_id IS NOT NULL
        OR (plugin.network_id IS NULL AND (
          (target_network_id IS NULL AND (app_is_platform_admin() OR app_is_notification_delivery()))
          OR EXISTS (SELECT 1 FROM ancestors)
        ))
      )
    ORDER BY ancestor.depth DESC NULLS LAST
    LIMIT 1
$$;

REVOKE ALL ON FUNCTION effective_network_plugin_status(BIGINT, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_network_plugin_status(BIGINT, VARCHAR) TO app_runtime;

-- Site presentation resolves before a tenant transaction exists, so this
-- SECURITY DEFINER function walks the bounded Network lineage directly. For
-- each theme key, an exact Site directive wins, followed by the nearest
-- Network directive and then the Platform default.
CREATE OR REPLACE FUNCTION effective_site_theme_key(
    target_network_id BIGINT,
    target_site_id BIGINT
)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH lineage AS (
        SELECT ancestor.network_id,
               ancestor.distance_from_candidate AS distance_from_target
        FROM network_ancestor_chain_raw(target_network_id) AS ancestor
    ), candidates AS (
        SELECT theme.id,
               theme.theme_key,
               theme.status,
               2 AS scope_priority,
               0 AS network_distance
        FROM themes AS theme
        WHERE theme.network_id = target_network_id
          AND theme.site_id = target_site_id

        UNION ALL

        SELECT theme.id,
               theme.theme_key,
               theme.status,
               1 AS scope_priority,
               lineage.distance_from_target AS network_distance
        FROM lineage
        JOIN themes AS theme
          ON theme.network_id = lineage.network_id
         AND theme.site_id IS NULL

        UNION ALL

        SELECT theme.id,
               theme.theme_key,
               theme.status,
               0 AS scope_priority,
               0 AS network_distance
        FROM themes AS theme
        WHERE theme.network_id IS NULL
          AND theme.site_id IS NULL
    ), effective AS (
        SELECT DISTINCT ON (candidate.theme_key)
               candidate.id,
               candidate.theme_key,
               candidate.status,
               candidate.scope_priority,
               candidate.network_distance
        FROM candidates AS candidate
        ORDER BY candidate.theme_key,
                 candidate.scope_priority DESC,
                 candidate.network_distance,
                 candidate.id
    )
    SELECT effective.theme_key
    FROM effective
    WHERE effective.status = 'enabled'
    ORDER BY effective.scope_priority DESC,
             effective.network_distance,
             effective.theme_key
    LIMIT 1
$$;

REVOKE ALL ON FUNCTION effective_site_theme_key(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_site_theme_key(BIGINT, BIGINT) TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00015_configuration_hierarchy is an irreversible authority cutover';
END $$;
