-- +migrate Up
-- Network-owned user policy inherits from root to leaf. Exact child rows are
-- directives: the nearest membership, Member Type, role definition, role
-- assignment, or capability decision wins without copying ancestor data.

CREATE FUNCTION app_network_scope_contains(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT CASE
        WHEN NULLIF(current_setting('app.network_id', true), '') ~ '^[1-9][0-9]*$'
        THEN EXISTS (
            SELECT 1
            FROM network_descendant_chain(
                NULLIF(current_setting('app.network_id', true), '')::BIGINT
            ) AS descendant
            WHERE descendant.network_id = candidate_network_id
        )
        ELSE FALSE
    END
$$;

CREATE FUNCTION app_user_network_access(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH RECURSIVE ancestors AS (
        SELECT network.id, network.parent_network_id, ARRAY[network.id] AS visited_ids, 0 AS distance
        FROM networks AS network
        WHERE network.id = candidate_network_id

        UNION ALL

        SELECT parent.id,
               parent.parent_network_id,
               ancestors.visited_ids || parent.id,
               ancestors.distance + 1
        FROM ancestors
        JOIN networks AS parent ON parent.id = ancestors.parent_network_id
        WHERE NOT parent.id = ANY(ancestors.visited_ids)
    ), nearest AS (
        SELECT membership.status
        FROM ancestors
        JOIN user_data AS membership
          ON membership.network_id = ancestors.id
         AND membership.record_type = 'membership'
         AND app_user_matches(membership.user_id)
        ORDER BY ancestors.distance
        LIMIT 1
    )
    SELECT EXISTS (SELECT 1 FROM nearest WHERE nearest.status = 'active')
$$;

-- A user operating from an ancestor Network may resolve a descendant's
-- lineage. Traversal and ordering remain centralized in this canonical
-- primitive; the extra guard only broadens its authorized starting points.
CREATE OR REPLACE FUNCTION network_ancestor_chain(candidate_network_id BIGINT)
RETURNS TABLE(network_id BIGINT, depth INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH authorized AS (
        SELECT network.id
        FROM networks AS network
        WHERE network.id = candidate_network_id
          AND (
              pg_trigger_depth() > 0
              OR app_is_platform_admin()
              OR app_is_authentication()
              OR app_network_matches(network.id)
              OR app_network_scope_contains(network.id)
              OR app_user_network_access(network.id)
              OR app_user_network_member(network.id)
          )
    ), ordered AS (
        SELECT ancestor.network_id,
               ROW_NUMBER() OVER (ORDER BY ancestor.distance_from_candidate DESC) - 1 AS depth
        FROM authorized
        CROSS JOIN LATERAL network_ancestor_chain_raw(authorized.id) AS ancestor
    )
    SELECT ordered.network_id, ordered.depth::INTEGER
    FROM ordered
    ORDER BY ordered.depth
$$;

CREATE FUNCTION effective_network_memberships(target_network_id BIGINT)
RETURNS TABLE(
    membership_id BIGINT,
    source_network_id BIGINT,
    user_id BIGINT,
    member_slug VARCHAR(120),
    network_role VARCHAR(30),
    membership_status VARCHAR(30),
    member_type_key VARCHAR(100),
    joined_at TIMESTAMPTZ,
    source_depth INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT DISTINCT ON (membership.user_id)
           membership.id,
           membership.network_id,
           membership.user_id,
           membership.member_slug,
           membership.role,
           membership.status,
           membership.member_type_key,
           membership.joined_at,
           ancestor.depth
    FROM network_ancestor_chain(target_network_id) AS ancestor
    JOIN user_data AS membership
      ON membership.network_id = ancestor.network_id
     AND membership.record_type = 'membership'
    ORDER BY membership.user_id, ancestor.depth DESC
$$;

CREATE FUNCTION effective_network_membership(target_network_id BIGINT, target_user_id BIGINT)
RETURNS TABLE(
    membership_id BIGINT,
    source_network_id BIGINT,
    user_id BIGINT,
    member_slug VARCHAR(120),
    network_role VARCHAR(30),
    membership_status VARCHAR(30),
    member_type_key VARCHAR(100),
    joined_at TIMESTAMPTZ,
    source_depth INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT membership.*
    FROM effective_network_memberships(target_network_id) AS membership
    WHERE membership.user_id = target_user_id
$$;

CREATE OR REPLACE FUNCTION effective_member_type_id(
    target_network_id BIGINT,
    target_member_type_key TEXT
)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH candidates AS (
        SELECT definition.id,
               definition.definition_state,
               definition.status,
               ancestor.depth
        FROM network_ancestor_chain(target_network_id) AS ancestor
        JOIN member_types AS definition
          ON definition.scope_type = 'network'
         AND definition.network_id = ancestor.network_id
         AND definition.member_type_key = target_member_type_key
        WHERE definition.definition_state <> 'inherit'

        UNION ALL

        SELECT definition.id,
               definition.definition_state,
               definition.status,
               -1
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform'
          AND definition.member_type_key = target_member_type_key
          AND definition.definition_state = 'defined'
    ), nearest AS (
        SELECT candidates.*
        FROM candidates
        ORDER BY candidates.depth DESC
        LIMIT 1
    )
    SELECT nearest.id
    FROM nearest
    WHERE nearest.definition_state = 'defined'
      AND nearest.status = 'active'
$$;

-- Member Type definition changes validate only assignments that can be
-- affected by the changed immutable identity and lineage. The original
-- statement trigger scanned every membership after every definition write.
CREATE INDEX user_data_member_type_integrity_idx
    ON user_data (member_type_key, network_id)
    WHERE record_type = 'membership' AND member_type_key IS NOT NULL;

CREATE FUNCTION assert_assigned_member_type_scope_valid(
    changed_network_id BIGINT,
    changed_member_type_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF changed_network_id IS NULL THEN
        IF EXISTS (
            SELECT 1
            FROM user_data AS membership
            WHERE membership.record_type = 'membership'
              AND membership.member_type_key = changed_member_type_key
              AND effective_member_type_id(
                    membership.network_id,
                    membership.member_type_key
                  ) IS NULL
        ) THEN
            RAISE EXCEPTION 'member type change would invalidate an existing assignment';
        END IF;
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM network_descendant_chain(changed_network_id) AS descendant
        JOIN user_data AS membership
          ON membership.network_id = descendant.network_id
         AND membership.record_type = 'membership'
         AND membership.member_type_key = changed_member_type_key
        WHERE effective_member_type_id(
                  membership.network_id,
                  membership.member_type_key
              ) IS NULL
    ) THEN
        RAISE EXCEPTION 'member type change would invalidate an existing assignment';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION ensure_assigned_member_types_remain_valid()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF TG_OP = 'DELETE'
       OR (
           TG_OP = 'UPDATE'
           AND (
               NEW.network_id IS DISTINCT FROM OLD.network_id
               OR NEW.member_type_key IS DISTINCT FROM OLD.member_type_key
               OR NEW.definition_state IS DISTINCT FROM OLD.definition_state
               OR NEW.status IS DISTINCT FROM OLD.status
           )
       ) THEN
        PERFORM assert_assigned_member_type_scope_valid(
            OLD.network_id,
            OLD.member_type_key
        );
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE')
       AND (
           TG_OP = 'INSERT'
           OR NEW.network_id IS DISTINCT FROM OLD.network_id
           OR NEW.member_type_key IS DISTINCT FROM OLD.member_type_key
           OR NEW.definition_state IS DISTINCT FROM OLD.definition_state
           OR NEW.status IS DISTINCT FROM OLD.status
       ) THEN
        PERFORM assert_assigned_member_type_scope_valid(
            NEW.network_id,
            NEW.member_type_key
        );
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER member_types_assignment_integrity ON member_types;
CREATE TRIGGER member_types_assignment_integrity
    AFTER INSERT OR UPDATE OR DELETE ON member_types
    FOR EACH ROW EXECUTE FUNCTION ensure_assigned_member_types_remain_valid();

REVOKE ALL ON FUNCTION assert_assigned_member_type_scope_valid(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION assert_assigned_member_type_scope_valid(BIGINT, TEXT) TO app_runtime;

-- A Network assignment may reference an inherited role definition. The role
-- key remains the logical identity, so display-name changes do not break maps.
CREATE OR REPLACE FUNCTION validate_role_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    definition roles%ROWTYPE;
BEGIN
    SELECT * INTO definition FROM roles WHERE id = NEW.role_id AND definition_state = 'defined';
    IF NOT FOUND OR definition.role_key = 'guest' THEN
        RAISE EXCEPTION 'role is not assignable';
    END IF;
    IF definition.role_key = 'admin' AND NEW.scope_type <> 'site' THEN
        RAISE EXCEPTION 'Administrator is Site scoped';
    END IF;
    IF definition.scope_type = 'network' AND (
        NEW.network_id IS NULL
        OR NOT EXISTS (
            SELECT 1
            FROM network_ancestor_chain(NEW.network_id) AS ancestor
            WHERE ancestor.network_id = definition.network_id
        )
    ) THEN
        RAISE EXCEPTION 'role assignment is outside its Network hierarchy';
    END IF;
    IF definition.scope_type = 'site' AND (
        NEW.scope_type <> 'site'
        OR NEW.network_id IS DISTINCT FROM definition.network_id
        OR NEW.site_id IS DISTINCT FROM definition.site_id
    ) THEN
        RAISE EXCEPTION 'role assignment is outside its Site';
    END IF;
    IF NEW.assignment_source = 'user_membership' AND NOT EXISTS (
        SELECT 1
        FROM user_memberships AS user_membership
        JOIN user_membership_plans AS plan
          ON plan.id = user_membership.user_membership_plan_id
         AND plan.network_id = user_membership.network_id
        WHERE user_membership.id = NEW.source_user_membership_id
          AND user_membership.network_id = NEW.network_id
          AND user_membership.user_id = NEW.user_id
          AND user_membership.status = 'active'
          AND plan.assigned_role_id = NEW.role_id
          AND NEW.scope_type = 'network'
          AND NEW.site_id IS NULL
    ) THEN
        RAISE EXCEPTION 'membership-controlled role assignment does not match its active membership plan';
    END IF;
    RETURN NEW;
END;
$$;

-- Read inherited rows, but retain every exact-scope write policy. A child
-- override is always written to the child and never mutates its ancestor.
DROP POLICY networks_read ON networks;
CREATE POLICY networks_read ON networks FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(id)
        OR app_network_scope_contains(id)
        OR app_user_network_access(id)
        OR app_user_network_member(id)
    );

DROP POLICY sites_read ON sites;
CREATE POLICY sites_read ON sites FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(network_id)
        OR app_network_scope_contains(network_id)
        OR app_user_network_access(network_id)
        OR app_user_network_member(network_id)
    );

DROP POLICY users_read ON users;
CREATE POLICY users_read ON users FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_is_authentication()
        OR app_user_matches(id)
        OR EXISTS (
            SELECT 1
            FROM user_session AS matched_session
            WHERE matched_session.user_id = users.id
              AND app_session_token_matches(matched_session.token_hash)
              AND matched_session.expires_at > NOW()
              AND matched_session.revoked_at IS NULL
        )
        OR EXISTS (
            SELECT 1
            FROM effective_network_membership(
                NULLIF(current_setting('app.network_id', true), '')::BIGINT,
                users.id
            ) AS membership
            WHERE membership.membership_status = 'active'
        )
    );

DROP POLICY user_data_read ON user_data;
CREATE POLICY user_data_read ON user_data FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_user_matches(user_id)
        OR (
            record_type = 'membership'
            AND app_network_ancestor_matches(user_data.network_id)
        )
    );

DROP POLICY member_types_read ON member_types;
CREATE POLICY member_types_read ON member_types FOR SELECT
    USING (
        app_is_platform_admin()
        OR scope_type = 'platform'
        OR (
            network_id IS NOT NULL
            AND app_network_ancestor_matches(member_types.network_id)
        )
    );

DROP POLICY roles_read ON roles;
CREATE POLICY roles_read ON roles FOR SELECT
    USING (
        app_is_platform_admin()
        OR scope_type = 'platform'
        OR (
            network_id IS NOT NULL
            AND app_network_ancestor_matches(roles.network_id)
        )
    );

DROP POLICY role_assignments_read ON role_assignments;
CREATE POLICY role_assignments_read ON role_assignments FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_network_ancestor_matches(role_assignments.network_id)
            AND (app_is_network_admin() OR app_user_matches(user_id))
        )
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    );

REVOKE ALL ON FUNCTION app_network_scope_contains(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_user_network_access(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION effective_network_memberships(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION effective_network_membership(BIGINT, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION effective_member_type_id(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_network_scope_contains(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION app_user_network_access(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION effective_network_memberships(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION effective_network_membership(BIGINT, BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION effective_member_type_id(BIGINT, TEXT) TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00013_user_policy_hierarchy is an irreversible authority cutover';
END $$;
