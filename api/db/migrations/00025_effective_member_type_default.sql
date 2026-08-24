-- +migrate Up
CREATE OR REPLACE FUNCTION effective_member_type_default_id(target_network_id BIGINT)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH candidates AS (
        SELECT definition.*,
               ancestor.distance_from_candidate AS distance
        FROM network_ancestor_chain_raw(target_network_id) AS ancestor
        JOIN member_types AS definition
          ON definition.scope_type = 'network'
         AND definition.network_id = ancestor.network_id
        WHERE definition.definition_state <> 'inherit'

        UNION ALL

        SELECT definition.*, 2147483647 AS distance
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform'
          AND definition.definition_state = 'defined'
    ), effective AS (
        SELECT DISTINCT ON (candidate.member_type_key) candidate.*
        FROM candidates AS candidate
        ORDER BY candidate.member_type_key, candidate.distance
    )
    SELECT effective.id
    FROM effective
    WHERE effective.definition_state = 'defined'
      AND effective.status = 'active'
      AND effective.is_default
    ORDER BY effective.distance, effective.member_type_key
    LIMIT 1
$$;

-- +migrate Down
CREATE OR REPLACE FUNCTION effective_member_type_default_id(target_network_id BIGINT)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH candidates AS (
        SELECT definition.member_type_key,
               ancestor.distance_from_candidate AS distance
        FROM network_ancestor_chain_raw(target_network_id) AS ancestor
        JOIN member_types AS definition
          ON definition.scope_type = 'network'
         AND definition.network_id = ancestor.network_id
         AND definition.definition_state = 'defined'
         AND definition.status = 'active'
         AND definition.is_default

        UNION ALL

        SELECT definition.member_type_key, 2147483647 AS distance
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform'
          AND definition.definition_state = 'defined'
          AND definition.status = 'active'
          AND definition.is_default
    )
    SELECT effective_member_type_id(target_network_id, candidate.member_type_key)
    FROM candidates AS candidate
    WHERE effective_member_type_id(target_network_id, candidate.member_type_key) IS NOT NULL
    ORDER BY candidate.distance, candidate.member_type_key
    LIMIT 1
$$;
