-- +migrate Up
-- Networks form one cycle-safe hierarchy. All inheritance consumers use
-- network_ancestor_chain() so traversal order and cycle handling stay canonical.

ALTER TABLE networks
    ADD COLUMN parent_network_id BIGINT;

ALTER TABLE networks
    ADD CONSTRAINT networks_parent_network_not_self
        CHECK (parent_network_id IS NULL OR parent_network_id <> id),
    ADD CONSTRAINT networks_parent_network_fk
        FOREIGN KEY (parent_network_id) REFERENCES networks(id)
        ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE INDEX networks_parent_network_idx
    ON networks (parent_network_id, name, id)
    WHERE parent_network_id IS NOT NULL;

CREATE FUNCTION network_ancestor_chain_raw(candidate_network_id BIGINT)
RETURNS TABLE(network_id BIGINT, distance_from_candidate INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH RECURSIVE ancestors AS (
        SELECT network.id AS network_id,
               network.parent_network_id,
               ARRAY[network.id] AS visited_network_ids,
               0 AS distance_from_candidate
        FROM networks AS network
        WHERE network.id = candidate_network_id

        UNION ALL

        SELECT parent.id,
               parent.parent_network_id,
               ancestors.visited_network_ids || parent.id,
               ancestors.distance_from_candidate + 1
        FROM ancestors
        JOIN networks AS parent ON parent.id = ancestors.parent_network_id
        WHERE NOT parent.id = ANY(ancestors.visited_network_ids)
    )
    SELECT ancestors.network_id, ancestors.distance_from_candidate::INTEGER
    FROM ancestors
    ORDER BY ancestors.distance_from_candidate
$$;

CREATE FUNCTION network_ancestor_chain(candidate_network_id BIGINT)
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
              OR app_network_matches(network.id)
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

CREATE FUNCTION network_descendant_chain(candidate_network_id BIGINT)
RETURNS TABLE(network_id BIGINT, depth INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH RECURSIVE descendants AS (
        SELECT network.id AS network_id,
               0 AS distance_from_candidate,
               ARRAY[network.id] AS visited_network_ids
        FROM networks AS network
        WHERE network.id = candidate_network_id
          AND (
              pg_trigger_depth() > 0
              OR app_is_platform_admin()
              OR app_network_matches(network.id)
              OR app_user_network_member(network.id)
          )

        UNION ALL

        SELECT child.id,
               descendants.distance_from_candidate + 1,
               descendants.visited_network_ids || child.id
        FROM descendants
        JOIN networks AS child
          ON child.parent_network_id = descendants.network_id
        WHERE NOT child.id = ANY(descendants.visited_network_ids)
    )
    SELECT descendants.network_id,
           descendants.distance_from_candidate::INTEGER AS depth
    FROM descendants
    ORDER BY descendants.distance_from_candidate, descendants.network_id
$$;

CREATE FUNCTION app_network_ancestor_matches(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT CASE
        WHEN NULLIF(current_setting('app.network_id', TRUE), '') ~ '^[1-9][0-9]*$'
        THEN EXISTS (
            SELECT 1
            FROM network_ancestor_chain(
                NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT
            ) AS ancestor
            WHERE ancestor.network_id = candidate_network_id
        )
        ELSE FALSE
    END
$$;

CREATE FUNCTION enforce_network_hierarchy()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    parent_status VARCHAR(30);
BEGIN
    -- Serialize hierarchy writes. Application mutations acquire the same
    -- advisory lock in a preceding statement so their validation sees the
    -- latest committed hierarchy under READ COMMITTED isolation.
    PERFORM pg_advisory_xact_lock(1095649614, 1);

    IF NEW.parent_network_id IS NOT NULL THEN
        SELECT network.status
        INTO parent_status
        FROM networks AS network
        WHERE network.id = NEW.parent_network_id;

        IF parent_status IS NULL THEN
            RAISE EXCEPTION 'parent Network does not exist'
                USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF parent_status <> 'active' THEN
            RAISE EXCEPTION 'parent Network must be active'
                USING ERRCODE = 'check_violation';
        END IF;
        IF EXISTS (
            SELECT 1
            FROM network_ancestor_chain(NEW.parent_network_id) AS ancestor
            WHERE ancestor.network_id = NEW.id
        ) THEN
            RAISE EXCEPTION 'Network hierarchy cannot contain a cycle'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF NEW.status <> 'active' AND EXISTS (
        SELECT 1
        FROM networks AS child
        WHERE child.parent_network_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'a parent Network must remain active'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER networks_enforce_hierarchy
    BEFORE INSERT OR UPDATE OF parent_network_id, status ON networks
    FOR EACH ROW EXECUTE FUNCTION enforce_network_hierarchy();

REVOKE ALL ON FUNCTION network_ancestor_chain_raw(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION network_ancestor_chain(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION network_descendant_chain(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_network_ancestor_matches(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_network_hierarchy() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION network_ancestor_chain(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION network_descendant_chain(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION app_network_ancestor_matches(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION enforce_network_hierarchy() TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00010_network_hierarchy is an irreversible authority cutover';
END $$;
