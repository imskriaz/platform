-- +migrate Up
-- Reparenting changes the ancestor set for every Network in the moved subtree.
-- Explicit references to inherited definitions must remain valid after that
-- change. Dependency writes take the shared side of the hierarchy lock so
-- ordinary writes remain concurrent while a rare hierarchy mutation sees a
-- stable dependency set.

CREATE FUNCTION lock_network_hierarchy_dependency_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared(1095649614, 1);
    RETURN NULL;
END;
$$;

CREATE TRIGGER member_types_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON member_types
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER user_data_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON user_data
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER role_assignments_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON role_assignments
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER roles_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON roles
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER user_membership_plans_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON user_membership_plans
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER field_meta_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON field_meta
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER field_group_meta_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON field_group_meta
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER fields_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON fields
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER field_groups_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON field_groups
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();
CREATE TRIGGER post_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON post
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();

CREATE FUNCTION network_reparent_blocker(
    moving_network_id BIGINT,
    new_parent_network_id BIGINT
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
    moved_network_ids BIGINT[];
    new_ancestor_network_ids BIGINT[];
BEGIN
    SELECT COALESCE(
        ARRAY_AGG(descendant.network_id ORDER BY descendant.depth, descendant.network_id),
        ARRAY[]::BIGINT[]
    )
    INTO moved_network_ids
    FROM network_descendant_chain(moving_network_id) AS descendant;

    IF COALESCE(ARRAY_LENGTH(moved_network_ids, 1), 0) = 0 THEN
        RETURN 'network_missing';
    END IF;

    SELECT COALESCE(
        ARRAY_AGG(ancestor.network_id ORDER BY ancestor.depth),
        ARRAY[]::BIGINT[]
    )
    INTO new_ancestor_network_ids
    FROM network_ancestor_chain(new_parent_network_id) AS ancestor;

    -- A descendant assignment may be protected by a definition inside the
    -- moved subtree. Otherwise it must resolve through the new parent lineage
    -- or the Platform definition.
    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT assignment.network_id, assignment.member_type_key
            FROM user_data AS assignment
            WHERE assignment.network_id = ANY(moved_network_ids)
              AND assignment.record_type = 'membership'
              AND assignment.member_type_key IS NOT NULL
        ) AS membership
        LEFT JOIN LATERAL (
            SELECT definition.id,
                   definition.definition_state,
                   definition.status
            FROM network_ancestor_chain(membership.network_id) AS ancestor
            JOIN member_types AS definition
              ON definition.scope_type = 'network'
             AND definition.network_id = ancestor.network_id
             AND definition.member_type_key = membership.member_type_key
            WHERE ancestor.network_id = ANY(moved_network_ids)
              AND definition.definition_state <> 'inherit'
            ORDER BY ancestor.depth DESC
            LIMIT 1
        ) AS internal_definition ON TRUE
        WHERE (
              (
                  internal_definition.id IS NOT NULL
                  AND (
                      internal_definition.definition_state <> 'defined'
                      OR internal_definition.status <> 'active'
                  )
              )
              OR (
                  internal_definition.id IS NULL
                  AND effective_member_type_id(
                      new_parent_network_id,
                      membership.member_type_key
                  ) IS NULL
              )
          )
    ) THEN
        RETURN 'member_type_assignment';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM role_assignments AS assignment
        JOIN roles AS role ON role.id = assignment.role_id
        WHERE assignment.network_id = ANY(moved_network_ids)
          AND role.scope_type = 'network'
          AND (
              role.definition_state <> 'defined'
              OR NOT (
                  role.network_id = ANY(moved_network_ids)
                  OR role.network_id = ANY(new_ancestor_network_ids)
              )
          )
    ) THEN
        RETURN 'role_assignment';
    END IF;

    -- A role assignment must not outlive the effective membership that made
    -- the user part of its Network. Exact memberships inside the moved branch
    -- continue to win; otherwise membership must survive through the new
    -- parent lineage.
    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT assignment.network_id, assignment.user_id
            FROM role_assignments AS assignment
            WHERE assignment.network_id = ANY(moved_network_ids)
        ) AS assignment
        LEFT JOIN LATERAL (
            SELECT membership.status
            FROM network_ancestor_chain(assignment.network_id) AS ancestor
            JOIN user_data AS membership
              ON membership.network_id = ancestor.network_id
             AND membership.record_type = 'membership'
             AND membership.membership_user_id = assignment.user_id
            WHERE ancestor.network_id = ANY(moved_network_ids)
            ORDER BY ancestor.depth DESC
            LIMIT 1
        ) AS internal_membership ON TRUE
        WHERE (
            internal_membership.status IS NOT NULL
            AND internal_membership.status <> 'active'
        ) OR (
            internal_membership.status IS NULL
            AND NOT EXISTS (
                SELECT 1
                FROM effective_network_membership(
                    new_parent_network_id,
                    assignment.user_id
                ) AS inherited_membership
                WHERE inherited_membership.membership_status = 'active'
            )
        )
    ) THEN
        RETURN 'role_assignment_membership';
    END IF;

    -- Plans currently use exact or Platform roles. Keeping this check
    -- hierarchy-aware also protects them if inherited plan roles are enabled.
    IF EXISTS (
        SELECT 1
        FROM user_membership_plans AS plan
        CROSS JOIN LATERAL (
            VALUES (plan.assigned_role_id), (plan.exit_role_id)
        ) AS selected_role(role_id)
        JOIN roles AS role ON role.id = selected_role.role_id
        WHERE plan.network_id = ANY(moved_network_ids)
          AND role.scope_type = 'network'
          AND (
              role.definition_state <> 'defined'
              OR NOT (
                  role.network_id = ANY(moved_network_ids)
                  OR role.network_id = ANY(new_ancestor_network_ids)
              )
          )
    ) THEN
        RETURN 'membership_plan_role';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM field_meta AS meta
        JOIN fields AS field ON field.id = meta.field_id
        JOIN field_groups AS schema_root ON schema_root.id = field.root_group_id
        WHERE meta.network_id = ANY(moved_network_ids)
          AND schema_root.site_id IS NULL
          AND schema_root.context_key = 'profile'
          AND schema_root.schema_key = 'default'
          AND schema_root.network_id IS NOT NULL
          AND NOT (
              schema_root.network_id = ANY(moved_network_ids)
              OR schema_root.network_id = ANY(new_ancestor_network_ids)
          )
    ) OR EXISTS (
        SELECT 1
        FROM field_group_meta AS meta
        JOIN field_groups AS field_group ON field_group.id = meta.field_group_id
        WHERE meta.network_id = ANY(moved_network_ids)
          AND field_group.site_id IS NULL
          AND field_group.context_key = 'profile'
          AND field_group.schema_key = 'default'
          AND field_group.network_id IS NOT NULL
          AND NOT (
              field_group.network_id = ANY(moved_network_ids)
              OR field_group.network_id = ANY(new_ancestor_network_ids)
          )
    ) THEN
        RETURN 'profile_override';
    END IF;

    -- Profile values are global user-owned rows: their network_id is required
    -- to be NULL and their immutable field FK remains valid after a reparent.
    -- The effective Profile projection simply stops selecting fields that are
    -- no longer in the target Network lineage, so these rows are not blockers.

    IF EXISTS (
        SELECT 1
        FROM post AS child_post
        JOIN post AS origin_post ON origin_post.id = child_post.origin_post_id
        WHERE child_post.network_id = ANY(moved_network_ids)
          AND child_post.origin_post_id <> child_post.id
          AND NOT (
              origin_post.network_id = ANY(moved_network_ids)
              OR origin_post.network_id = ANY(new_ancestor_network_ids)
          )
    ) THEN
        RETURN 'post_origin';
    END IF;

    RETURN NULL;
END;
$$;

-- Keep sparse Profile override identities inside the owning definition's
-- current ancestry. These row checks run after the shared hierarchy lock has
-- been acquired by the statement trigger.
CREATE FUNCTION validate_profile_field_meta_ancestry()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.network_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM fields AS field
        JOIN field_groups AS schema_root ON schema_root.id = field.root_group_id
        WHERE field.id = NEW.field_id
          AND schema_root.site_id IS NULL
          AND schema_root.context_key = 'profile'
          AND schema_root.schema_key = 'default'
          AND schema_root.network_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM network_ancestor_chain(NEW.network_id) AS ancestor
              WHERE ancestor.network_id = schema_root.network_id
          )
    ) THEN
        RAISE EXCEPTION 'Profile field override is outside its Network hierarchy'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION validate_profile_group_meta_ancestry()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM field_groups AS field_group
        WHERE field_group.id = NEW.field_group_id
          AND field_group.site_id IS NULL
          AND field_group.context_key = 'profile'
          AND field_group.schema_key = 'default'
          AND field_group.network_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM network_ancestor_chain(NEW.network_id) AS ancestor
              WHERE ancestor.network_id = field_group.network_id
          )
    ) THEN
        RAISE EXCEPTION 'Profile group override is outside its Network hierarchy'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER field_meta_validate_profile_ancestry
    BEFORE INSERT OR UPDATE OF network_id, field_id ON field_meta
    FOR EACH ROW EXECUTE FUNCTION validate_profile_field_meta_ancestry();
CREATE TRIGGER field_group_meta_validate_profile_ancestry
    BEFORE INSERT OR UPDATE OF network_id, field_group_id ON field_group_meta
    FOR EACH ROW EXECUTE FUNCTION validate_profile_group_meta_ancestry();

CREATE FUNCTION validate_role_assignment_effective_membership()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM effective_network_membership(NEW.network_id, NEW.user_id) AS membership
        WHERE membership.membership_status = 'active'
    ) THEN
        RAISE EXCEPTION 'role assignment requires an active effective Network membership'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER role_assignments_validate_effective_membership
    BEFORE INSERT OR UPDATE OF user_id, network_id ON role_assignments
    FOR EACH ROW EXECUTE FUNCTION validate_role_assignment_effective_membership();

CREATE FUNCTION enforce_network_reparent_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    blocker TEXT;
BEGIN
    IF NEW.parent_network_id IS NOT DISTINCT FROM OLD.parent_network_id THEN
        RETURN NEW;
    END IF;

    -- The canonical hierarchy trigger takes this lock too. Keeping it here
    -- makes this invariant independent of trigger-name ordering.
    PERFORM pg_advisory_xact_lock(1095649614, 1);
    blocker := network_reparent_blocker(NEW.id, NEW.parent_network_id);
    IF blocker IS NOT NULL THEN
        RAISE EXCEPTION 'Network reparent would invalidate inherited data: %', blocker
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER networks_enforce_reparent_integrity
    BEFORE UPDATE OF parent_network_id ON networks
    FOR EACH ROW EXECUTE FUNCTION enforce_network_reparent_integrity();

REVOKE ALL ON FUNCTION lock_network_hierarchy_dependency_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION network_reparent_blocker(BIGINT, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_network_reparent_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION validate_profile_field_meta_ancestry() FROM PUBLIC;
REVOKE ALL ON FUNCTION validate_profile_group_meta_ancestry() FROM PUBLIC;
REVOKE ALL ON FUNCTION validate_role_assignment_effective_membership() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_network_hierarchy_dependency_write() TO app_runtime;
GRANT EXECUTE ON FUNCTION network_reparent_blocker(BIGINT, BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION enforce_network_reparent_integrity() TO app_runtime;
GRANT EXECUTE ON FUNCTION validate_profile_field_meta_ancestry() TO app_runtime;
GRANT EXECUTE ON FUNCTION validate_profile_group_meta_ancestry() TO app_runtime;
GRANT EXECUTE ON FUNCTION validate_role_assignment_effective_membership() TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00017_network_reparent_integrity is an irreversible integrity cutover';
END $$;
