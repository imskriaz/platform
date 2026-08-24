-- +migrate Up
CREATE INDEX user_memberships_due_expiry_idx
    ON user_memberships (expires_at, id)
    WHERE status = 'active' AND expires_at IS NOT NULL;

CREATE FUNCTION expire_due_user_memberships(batch_limit INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    expired_count INTEGER;
BEGIN
    IF batch_limit < 1 OR batch_limit > 500 THEN
        RAISE EXCEPTION 'membership expiry batch limit is invalid'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    WITH candidates AS MATERIALIZED (
        SELECT membership.id,
               membership.network_id,
               membership.user_id,
               plan.exit_role_id,
               membership.expires_at
        FROM user_memberships AS membership
        JOIN user_membership_plans AS plan
          ON plan.id = membership.user_membership_plan_id
         AND plan.network_id = membership.network_id
        WHERE membership.status = 'active'
          AND membership.expires_at IS NOT NULL
          AND membership.expires_at <= NOW()
        ORDER BY membership.expires_at, membership.id
        LIMIT batch_limit
        FOR UPDATE OF membership SKIP LOCKED
    ), reassigned AS (
        UPDATE role_assignments AS assignment
        SET role_id = candidate.exit_role_id,
            assignment_source = 'manual',
            source_user_membership_id = NULL
        FROM candidates AS candidate
        WHERE assignment.scope_type = 'network'
          AND assignment.network_id = candidate.network_id
          AND assignment.site_id IS NULL
          AND assignment.user_id = candidate.user_id
          AND assignment.source_user_membership_id = candidate.id
        RETURNING candidate.id
    ), expired AS (
        UPDATE user_memberships AS membership
        SET status = 'expired', ended_at = membership.expires_at
        FROM candidates AS candidate
        WHERE membership.id = candidate.id
        RETURNING membership.id
    )
    SELECT COUNT(*)::INTEGER INTO expired_count FROM expired;

    RETURN expired_count;
END;
$$;

REVOKE ALL ON FUNCTION expire_due_user_memberships(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expire_due_user_memberships(INTEGER) TO app_runtime;

-- +migrate Down
DROP FUNCTION expire_due_user_memberships(INTEGER);
DROP INDEX user_memberships_due_expiry_idx;
