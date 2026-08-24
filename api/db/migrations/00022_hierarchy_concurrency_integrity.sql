-- +migrate Up
-- A membership assignment can wait behind a Member Type definition change.
-- Its validation must start after that wait with a fresh READ COMMITTED
-- snapshot; STABLE would retain the statement snapshot from before the lock.

CREATE OR REPLACE FUNCTION validate_user_data_member_type()
RETURNS TRIGGER
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.member_type_key IS NOT NULL
       AND effective_member_type_id(NEW.network_id, NEW.member_type_key) IS NULL THEN
        RAISE EXCEPTION 'member type is not active for this Network';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION protect_member_type_key()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.member_type_key IS DISTINCT FROM OLD.member_type_key THEN
        RAISE EXCEPTION 'member type key is immutable'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER member_types_protect_key
    BEFORE UPDATE OF member_type_key ON member_types
    FOR EACH ROW EXECUTE FUNCTION protect_member_type_key();

-- Locking an inherited membership is intentionally separate from mutating it.
-- Runtime RLS keeps ancestor rows read-only to a child Network administrator;
-- this helper can lock only the nearest active effective membership and
-- returns no member data.
CREATE FUNCTION lock_active_effective_network_membership(
    target_network_id BIGINT,
    target_user_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
    locked_membership_id BIGINT;
BEGIN
    IF target_network_id IS NULL OR target_user_id IS NULL THEN
        RAISE EXCEPTION 'invalid effective membership lock target'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF NOT app_is_platform_admin() THEN
        IF NOT app_network_matches(target_network_id)
           OR NULLIF(current_setting('app.user_id', TRUE), '') !~ '^[1-9][0-9]*$' THEN
            RAISE EXCEPTION 'effective membership lock is not authorized'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF NOT app_is_network_admin()
           AND NOT app_user_matches(target_user_id) THEN
            RAISE EXCEPTION 'effective membership lock is not authorized'
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;

    SELECT membership.id
    INTO locked_membership_id
    FROM network_ancestor_chain_raw(target_network_id) AS ancestor
    JOIN user_data AS membership
      ON membership.network_id = ancestor.network_id
     AND membership.user_id = target_user_id
     AND membership.record_type = 'membership'
     AND membership.status = 'active'
    ORDER BY ancestor.distance_from_candidate, membership.id DESC
    LIMIT 1
    FOR UPDATE OF membership;

    RETURN locked_membership_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION protect_member_type_key() FROM PUBLIC;
REVOKE ALL ON FUNCTION lock_active_effective_network_membership(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_active_effective_network_membership(BIGINT, BIGINT) TO app_runtime;

-- +migrate Down
DROP TRIGGER member_types_protect_key ON member_types;
DROP FUNCTION lock_active_effective_network_membership(BIGINT, BIGINT);
DROP FUNCTION protect_member_type_key();

CREATE OR REPLACE FUNCTION validate_user_data_member_type()
RETURNS TRIGGER
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.member_type_key IS NOT NULL
       AND effective_member_type_id(NEW.network_id, NEW.member_type_key) IS NULL THEN
        RAISE EXCEPTION 'member type is not active for this Network';
    END IF;
    RETURN NEW;
END;
$$;
