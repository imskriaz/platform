-- +migrate Up
-- Role deletion must see dependencies in the complete affected hierarchy,
-- even though the runtime tables use forced row-level security. Dependency
-- writes share one database lock; the rare deletion inspection takes its
-- exclusive side so the decision and tombstone remain race-free.

CREATE FUNCTION lock_role_deletion_dependency_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared(1380929362, 1);
    RETURN NULL;
END;
$$;

CREATE TRIGGER roles_lock_deletion_dependencies
    BEFORE INSERT OR UPDATE OR DELETE ON roles
    FOR EACH STATEMENT EXECUTE FUNCTION lock_role_deletion_dependency_write();
CREATE TRIGGER role_assignments_lock_deletion_dependencies
    BEFORE INSERT OR UPDATE OR DELETE ON role_assignments
    FOR EACH STATEMENT EXECUTE FUNCTION lock_role_deletion_dependency_write();
CREATE TRIGGER user_membership_plans_lock_role_deletion_dependencies
    BEFORE INSERT OR UPDATE OR DELETE ON user_membership_plans
    FOR EACH STATEMENT EXECUTE FUNCTION lock_role_deletion_dependency_write();

CREATE FUNCTION inspect_role_deletion_dependencies(
    target_scope_type TEXT,
    target_network_id BIGINT,
    target_site_id BIGINT,
    target_role_key TEXT
)
RETURNS TABLE(
    source_role_id BIGINT,
    source_definition_state TEXT,
    source_is_default BOOLEAN,
    has_assignment BOOLEAN,
    has_membership_plan BOOLEAN,
    has_dependent_role BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
    resolved_role RECORD;
BEGIN
    IF target_scope_type NOT IN ('platform', 'network', 'site')
       OR target_role_key IS NULL
       OR target_role_key = ''
       OR (target_scope_type = 'platform' AND (target_network_id IS NOT NULL OR target_site_id IS NOT NULL))
       OR (target_scope_type = 'network' AND (target_network_id IS NULL OR target_site_id IS NOT NULL))
       OR (target_scope_type = 'site' AND (target_network_id IS NULL OR target_site_id IS NULL)) THEN
        RAISE EXCEPTION 'invalid role deletion scope' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF NOT (
        app_is_platform_admin()
        OR (
            target_scope_type <> 'platform'
            AND app_is_network_admin()
            AND app_network_matches(target_network_id)
        )
        OR (
            target_scope_type = 'site'
            AND app_is_site_admin()
            AND app_network_matches(target_network_id)
            AND app_site_matches(target_site_id)
        )
    ) THEN
        RAISE EXCEPTION 'role deletion inspection is not authorized'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF target_scope_type = 'network'
       AND NOT EXISTS (SELECT 1 FROM networks WHERE id = target_network_id) THEN
        RAISE EXCEPTION 'invalid role deletion scope' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF target_scope_type = 'site'
       AND NOT EXISTS (
           SELECT 1 FROM sites
           WHERE id = target_site_id AND network_id = target_network_id
       ) THEN
        RAISE EXCEPTION 'invalid role deletion scope' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    -- Serialize the inspection with all writes that can create or redirect a
    -- dependency. The caller writes the tombstone in this same transaction.
    PERFORM pg_advisory_xact_lock(1380929362, 1);

    SELECT candidate.id, candidate.definition_state, candidate.is_default
    INTO resolved_role
    FROM roles AS candidate
    LEFT JOIN network_ancestor_chain_raw(target_network_id) AS ancestor
      ON candidate.scope_type = 'network'
     AND candidate.network_id = ancestor.network_id
    WHERE candidate.role_key = target_role_key
      AND candidate.definition_state <> 'inherit'
      AND (
          candidate.scope_type = 'platform'
          OR (
              target_scope_type <> 'platform'
              AND candidate.scope_type = 'network'
              AND ancestor.network_id IS NOT NULL
          )
          OR (
              target_scope_type = 'site'
              AND candidate.scope_type = 'site'
              AND candidate.network_id = target_network_id
              AND candidate.site_id = target_site_id
          )
      )
    ORDER BY
        CASE candidate.scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
        ancestor.distance_from_candidate NULLS LAST
    LIMIT 1;

    IF resolved_role.id IS NULL THEN
        RETURN QUERY SELECT
            NULL::BIGINT, NULL::TEXT, FALSE, FALSE, FALSE, FALSE;
        RETURN;
    END IF;

    RETURN QUERY
    WITH RECURSIVE affected_networks(network_id, visited_network_ids) AS (
        SELECT target_network_id, ARRAY[target_network_id]
        WHERE target_scope_type = 'network'

        UNION ALL

        SELECT child.id, affected.visited_network_ids || child.id
        FROM affected_networks AS affected
        JOIN networks AS child ON child.parent_network_id = affected.network_id
        WHERE NOT child.id = ANY(affected.visited_network_ids)
    ), affected_roles AS (
        SELECT dependent.id,
               dependent.network_id,
               dependent.site_id,
               dependent.base_role_key
        FROM roles AS dependent
        WHERE dependent.definition_state = 'defined'
          AND dependent.base_role_key = target_role_key
          AND (
              target_scope_type = 'platform'
              OR (
                  target_scope_type = 'network'
                  AND dependent.network_id IN (SELECT network_id FROM affected_networks)
              )
              OR (
                  target_scope_type = 'site'
                  AND dependent.scope_type = 'site'
                  AND dependent.network_id = target_network_id
                  AND dependent.site_id = target_site_id
              )
          )
    )
    SELECT
        resolved_role.id,
        resolved_role.definition_state::TEXT,
        resolved_role.is_default,
        EXISTS (
            SELECT 1
            FROM role_assignments AS assignment
            WHERE assignment.role_id = resolved_role.id
              AND (
                  target_scope_type = 'platform'
                  OR (
                      target_scope_type = 'network'
                      AND assignment.network_id IN (SELECT network_id FROM affected_networks)
                  )
                  OR (
                      target_scope_type = 'site'
                      AND assignment.scope_type = 'site'
                      AND assignment.network_id = target_network_id
                      AND assignment.site_id = target_site_id
                  )
              )
        ),
        EXISTS (
            SELECT 1
            FROM user_membership_plans AS plan
            WHERE (
                    plan.assigned_role_id = resolved_role.id
                    OR plan.exit_role_id = resolved_role.id
                  )
              AND (
                  target_scope_type = 'platform'
                  OR (
                      target_scope_type = 'network'
                      AND plan.network_id IN (SELECT network_id FROM affected_networks)
                  )
              )
        ),
        EXISTS (
            SELECT 1
            FROM affected_roles AS dependent
            CROSS JOIN LATERAL (
                SELECT candidate.id
                FROM roles AS candidate
                LEFT JOIN network_ancestor_chain_raw(dependent.network_id) AS ancestor
                  ON candidate.scope_type = 'network'
                 AND candidate.network_id = ancestor.network_id
                WHERE candidate.role_key = dependent.base_role_key
                  AND candidate.definition_state <> 'inherit'
                  AND (
                      candidate.scope_type = 'platform'
                      OR (
                          candidate.scope_type = 'network'
                          AND ancestor.network_id IS NOT NULL
                      )
                      OR (
                          candidate.scope_type = 'site'
                          AND candidate.network_id = dependent.network_id
                          AND candidate.site_id = dependent.site_id
                      )
                  )
                ORDER BY
                    CASE candidate.scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
                    ancestor.distance_from_candidate NULLS LAST
                LIMIT 1
            ) AS base_source
            WHERE base_source.id = resolved_role.id
        );
END;
$$;

REVOKE ALL ON FUNCTION lock_role_deletion_dependency_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION inspect_role_deletion_dependencies(TEXT, BIGINT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_role_deletion_dependency_write() TO app_runtime;
GRANT EXECUTE ON FUNCTION inspect_role_deletion_dependencies(TEXT, BIGINT, BIGINT, TEXT) TO app_runtime;

-- +migrate Down
DROP TRIGGER user_membership_plans_lock_role_deletion_dependencies ON user_membership_plans;
DROP TRIGGER role_assignments_lock_deletion_dependencies ON role_assignments;
DROP TRIGGER roles_lock_deletion_dependencies ON roles;
DROP FUNCTION inspect_role_deletion_dependencies(TEXT, BIGINT, BIGINT, TEXT);
DROP FUNCTION lock_role_deletion_dependency_write();
