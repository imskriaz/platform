-- +migrate Up
-- Keep point lookups, administration visibility, and notification delivery on
-- the same nearest-ancestor authorities as their list and configuration paths.

CREATE OR REPLACE FUNCTION effective_network_membership(
    target_network_id BIGINT,
    target_user_id BIGINT
)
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
    SELECT membership.id,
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
     AND membership.membership_user_id = target_user_id
    ORDER BY ancestor.depth DESC
    LIMIT 1
$$;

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
                NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT,
                users.id
            ) AS membership
            WHERE app_is_network_admin()
               OR app_is_site_admin()
               OR (
                   users.status = 'active'
                   AND membership.membership_status = 'active'
               )
        )
    );

DROP POLICY user_data_write ON user_data;
CREATE POLICY user_data_write ON user_data FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            record_type = 'membership'
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            record_type = 'field'
            AND network_id IS NULL
            AND app_user_matches(user_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            record_type = 'membership'
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            record_type = 'field'
            AND network_id IS NULL
            AND app_user_matches(user_id)
        )
    );

CREATE INDEX user_data_member_slug_global_lookup_idx
    ON user_data (member_slug, user_id)
    WHERE record_type = 'membership';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM user_data
        WHERE record_type = 'membership'
        GROUP BY member_slug
        HAVING COUNT(DISTINCT user_id) > 1
    ) THEN
        RAISE EXCEPTION 'existing member slugs identify different users';
    END IF;
END $$;

CREATE FUNCTION enforce_global_member_slug_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.record_type <> 'membership' THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(
        hashtextextended('member-slug:' || NEW.member_slug, 0)
    );
    IF EXISTS (
        SELECT 1
        FROM user_data AS membership
        WHERE membership.record_type = 'membership'
          AND membership.member_slug = NEW.member_slug
          AND membership.user_id <> NEW.user_id
    ) THEN
        RAISE EXCEPTION 'a member slug cannot identify different users'
            USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER user_data_global_member_slug_identity
    BEFORE INSERT OR UPDATE OF record_type, member_slug, user_id ON user_data
    FOR EACH ROW EXECUTE FUNCTION enforce_global_member_slug_identity();

REVOKE ALL ON FUNCTION enforce_global_member_slug_identity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enforce_global_member_slug_identity() TO app_runtime;

CREATE OR REPLACE FUNCTION assert_assigned_member_type_scope_valid(
    changed_network_id BIGINT,
    changed_member_type_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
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
SECURITY DEFINER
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

REVOKE ALL ON FUNCTION assert_assigned_member_type_scope_valid(BIGINT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION assert_assigned_member_type_scope_valid(BIGINT, TEXT) FROM app_runtime;

CREATE FUNCTION member_type_assignment_count(target_definition_id BIGINT)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT CASE
        WHEN definition.id IS NULL THEN 0
        WHEN definition.scope_type = 'platform' AND NOT app_is_platform_admin() THEN 0
        WHEN definition.scope_type = 'network'
             AND NOT app_is_platform_admin()
             AND NOT (
                 app_is_network_admin()
                 AND app_network_matches(definition.network_id)
             ) THEN 0
        ELSE (
            SELECT COUNT(*)
            FROM user_data AS membership
            WHERE membership.record_type = 'membership'
              AND membership.member_type_key = definition.member_type_key
              AND effective_member_type_id(
                    membership.network_id,
                    membership.member_type_key
                  ) = definition.id
        )
    END
    FROM (SELECT 1) AS seed
    LEFT JOIN member_types AS definition ON definition.id = target_definition_id
$$;

REVOKE ALL ON FUNCTION member_type_assignment_count(BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION member_type_assignment_count(BIGINT) TO app_runtime;

CREATE FUNCTION lock_member_type_definition_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    key TEXT;
    scope_key TEXT;
BEGIN
    FOR scope_key IN
        SELECT DISTINCT changed_scope
        FROM UNNEST(ARRAY[
            CASE WHEN TG_OP <> 'INSERT' THEN COALESCE(OLD.network_id::TEXT, 'platform') END,
            CASE WHEN TG_OP <> 'DELETE' THEN COALESCE(NEW.network_id::TEXT, 'platform') END
        ]) AS changed(changed_scope)
        WHERE changed_scope IS NOT NULL
        ORDER BY changed_scope
    LOOP
        PERFORM pg_advisory_xact_lock(
            hashtextextended('member-type-scope:' || scope_key, 0)
        );
    END LOOP;
    FOR key IN
        SELECT DISTINCT changed_key
        FROM UNNEST(ARRAY[
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.member_type_key END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.member_type_key END
        ]) AS changed(changed_key)
        WHERE changed_key IS NOT NULL
        ORDER BY changed_key
    LOOP
        PERFORM pg_advisory_xact_lock(
            hashtextextended('member-type:' || key, 0)
        );
    END LOOP;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE FUNCTION lock_membership_member_type_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    key TEXT;
BEGIN
    FOR key IN
        SELECT DISTINCT changed_key
        FROM UNNEST(ARRAY[
            CASE
                WHEN TG_OP <> 'INSERT' AND OLD.record_type = 'membership'
                THEN OLD.member_type_key
            END,
            CASE
                WHEN TG_OP <> 'DELETE' AND NEW.record_type = 'membership'
                THEN NEW.member_type_key
            END
        ]) AS changed(changed_key)
        WHERE changed_key IS NOT NULL
        ORDER BY changed_key
    LOOP
        PERFORM pg_advisory_xact_lock_shared(
            hashtextextended('member-type:' || key, 0)
        );
    END LOOP;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER member_types_definition_lock
    BEFORE INSERT OR UPDATE OR DELETE ON member_types
    FOR EACH ROW EXECUTE FUNCTION lock_member_type_definition_change();
CREATE TRIGGER user_data_10_member_type_lock
    BEFORE INSERT OR UPDATE OF record_type, member_type_key OR DELETE ON user_data
    FOR EACH ROW EXECUTE FUNCTION lock_membership_member_type_change();

REVOKE ALL ON FUNCTION lock_member_type_definition_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION lock_membership_member_type_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_member_type_definition_change() TO app_runtime;
GRANT EXECUTE ON FUNCTION lock_membership_member_type_change() TO app_runtime;

CREATE FUNCTION effective_member_type_default_id(target_network_id BIGINT)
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

        SELECT definition.member_type_key,
               2147483647 AS distance
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform'
          AND definition.definition_state = 'defined'
          AND definition.status = 'active'
          AND definition.is_default
    )
    SELECT effective_member_type_id(target_network_id, candidate.member_type_key)
    FROM candidates AS candidate
    WHERE effective_member_type_id(
              target_network_id,
              candidate.member_type_key
          ) IS NOT NULL
    ORDER BY candidate.distance, candidate.member_type_key
    LIMIT 1
$$;

CREATE FUNCTION assert_effective_member_type_defaults(changed_network_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF (
        SELECT COUNT(*)
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform'
          AND definition.definition_state = 'defined'
          AND definition.status = 'active'
          AND definition.is_default
    ) <> 1 THEN
        RAISE EXCEPTION 'exactly one active Platform Member Type default is required'
            USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM networks AS network
        WHERE (
                changed_network_id IS NULL
                OR network.id IN (
                    SELECT descendant.network_id
                    FROM network_descendant_chain(changed_network_id) AS descendant
                )
              )
          AND effective_member_type_default_id(network.id) IS NULL
    ) THEN
        RAISE EXCEPTION 'every Network requires one active effective Member Type default'
            USING ERRCODE = 'check_violation';
    END IF;
END;
$$;

CREATE FUNCTION enforce_effective_member_type_default()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM assert_effective_member_type_defaults(NEW.network_id);
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM assert_effective_member_type_defaults(OLD.network_id);
    ELSE
        PERFORM assert_effective_member_type_defaults(NEW.network_id);
        IF OLD.network_id IS DISTINCT FROM NEW.network_id THEN
            PERFORM assert_effective_member_type_defaults(OLD.network_id);
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER member_types_effective_default_integrity
    AFTER INSERT OR UPDATE OR DELETE ON member_types
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION enforce_effective_member_type_default();

REVOKE ALL ON FUNCTION effective_member_type_default_id(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION assert_effective_member_type_defaults(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_effective_member_type_default() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_member_type_default_id(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION enforce_effective_member_type_default() TO app_runtime;

CREATE OR REPLACE FUNCTION validate_notification_channel_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NOT EXISTS (
           SELECT 1
           FROM channels AS channel
           WHERE channel.id = NEW.channel_id
             AND channel.site_id IS NULL
             AND channel.status = 'enabled'
             AND notification_channel_is_effective_for_network(
                   NEW.network_id,
                   channel.id
                 )
             AND (
                 SPLIT_PART(channel.driver_key, '.', 1) = 'core'
                 OR effective_network_package_status(
                     NEW.network_id,
                     SPLIT_PART(channel.driver_key, '.', 1)::VARCHAR,
                     'module'
                 ) = 'enabled'
             )
       ) THEN
        RAISE EXCEPTION 'notification channel is not the active effective Network channel'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validate_notification_inbox_recipient()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.visibility = 'inbox' AND NOT EXISTS (
        SELECT 1
        FROM effective_network_membership(NEW.network_id, NEW.recipient_user_id) AS membership
        WHERE membership.membership_status = 'active'
    ) THEN
        RAISE EXCEPTION 'inbox notification recipient is not an active effective Network member'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00018_hierarchy_runtime_parity is an irreversible authority cutover';
END $$;
