-- +migrate Up
-- Platform/Network Theme rows offer availability; only Sites select one Theme.
DROP INDEX themes_one_enabled_per_scope_idx;
CREATE UNIQUE INDEX themes_one_enabled_per_scope_idx
    ON themes (network_id, site_id)
    WHERE status = 'enabled' AND site_id IS NOT NULL;

CREATE OR REPLACE FUNCTION effective_site_theme_key(target_network_id BIGINT, target_site_id BIGINT)
RETURNS TEXT LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT theme.theme_key
    FROM themes AS theme
    WHERE theme.network_id = target_network_id AND theme.site_id = target_site_id
      AND theme.status = 'enabled'
      AND NOT EXISTS (
          SELECT 1 FROM themes AS availability
          WHERE availability.network_id IS NULL AND availability.site_id IS NULL
            AND availability.theme_key = theme.theme_key AND availability.status = 'disabled'
      )
      AND COALESCE((
          SELECT availability.status
          FROM network_ancestor_chain_raw(target_network_id) AS ancestor
          JOIN themes AS availability ON availability.network_id = ancestor.network_id
            AND availability.site_id IS NULL AND availability.theme_key = theme.theme_key
          ORDER BY ancestor.distance_from_candidate LIMIT 1
      ), 'enabled') = 'enabled'
    LIMIT 1
$$;

-- +migrate Down
-- Refuse an incompatible rollback rather than choosing or deleting availability.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM themes WHERE status = 'enabled' AND site_id IS NULL
        GROUP BY network_id HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Restore at most one enabled Theme per availability scope before reverting migration00103';
    END IF;
END $$;
DROP INDEX themes_one_enabled_per_scope_idx;
CREATE UNIQUE INDEX themes_one_enabled_per_scope_idx
    ON themes (network_id, site_id) NULLS NOT DISTINCT
    WHERE status = 'enabled';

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
