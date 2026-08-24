-- +migrate Up
-- parent_network_id remains the sole hierarchy authority. This table is an
-- indexed, transactionally maintained projection that can be rebuilt exactly
-- from networks at any time.

CREATE TABLE network_closure (
    ancestor_network_id BIGINT NOT NULL
        REFERENCES networks(id) ON UPDATE CASCADE ON DELETE CASCADE,
    descendant_network_id BIGINT NOT NULL
        REFERENCES networks(id) ON UPDATE CASCADE ON DELETE CASCADE,
    distance INTEGER NOT NULL CHECK (distance >= 0),
    CONSTRAINT network_closure_primary_key
        PRIMARY KEY (ancestor_network_id, descendant_network_id),
    CONSTRAINT network_closure_distance_shape CHECK (
        (distance = 0 AND ancestor_network_id = descendant_network_id)
        OR (distance > 0 AND ancestor_network_id <> descendant_network_id)
    )
);

CREATE UNIQUE INDEX network_closure_descendant_distance_idx
    ON network_closure (descendant_network_id, distance)
    INCLUDE (ancestor_network_id);
CREATE INDEX network_closure_ancestor_distance_idx
    ON network_closure (ancestor_network_id, distance, descendant_network_id);

REVOKE ALL ON TABLE network_closure FROM PUBLIC;
REVOKE ALL ON TABLE network_closure FROM app_runtime;
ALTER TABLE network_closure ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_closure FORCE ROW LEVEL SECURITY;

CREATE FUNCTION rebuild_network_closure()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
    rebuilt_rows BIGINT;
BEGIN
    PERFORM pg_advisory_xact_lock(1095649614, 1);

    IF EXISTS (
        WITH RECURSIVE walk AS (
            SELECT network.id AS current_network_id,
                   network.parent_network_id,
                   ARRAY[network.id] AS visited_network_ids,
                   FALSE AS cycle
            FROM networks AS network

            UNION ALL

            SELECT parent.id,
                   parent.parent_network_id,
                   walk.visited_network_ids || parent.id,
                   parent.id = ANY(walk.visited_network_ids)
            FROM walk
            JOIN networks AS parent ON parent.id = walk.parent_network_id
            WHERE NOT walk.cycle
        )
        SELECT 1 FROM walk WHERE walk.cycle
    ) THEN
        RAISE EXCEPTION 'Network closure cannot be rebuilt from a cyclic hierarchy'
            USING ERRCODE = 'check_violation';
    END IF;

    DELETE FROM network_closure;
    INSERT INTO network_closure (
        ancestor_network_id,
        descendant_network_id,
        distance
    )
    WITH RECURSIVE paths AS (
        SELECT network.id AS ancestor_network_id,
               network.id AS descendant_network_id,
               network.parent_network_id,
               0 AS distance,
               ARRAY[network.id] AS visited_network_ids
        FROM networks AS network

        UNION ALL

        SELECT parent.id,
               paths.descendant_network_id,
               parent.parent_network_id,
               paths.distance + 1,
               paths.visited_network_ids || parent.id
        FROM paths
        JOIN networks AS parent ON parent.id = paths.parent_network_id
        WHERE NOT parent.id = ANY(paths.visited_network_ids)
    )
    SELECT paths.ancestor_network_id,
           paths.descendant_network_id,
           paths.distance
    FROM paths;

    GET DIAGNOSTICS rebuilt_rows = ROW_COUNT;
    RETURN rebuilt_rows;
END;
$$;

SELECT rebuild_network_closure();
ANALYZE network_closure;

CREATE OR REPLACE FUNCTION network_ancestor_chain_raw(candidate_network_id BIGINT)
RETURNS TABLE(network_id BIGINT, distance_from_candidate INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
    SELECT closure.ancestor_network_id,
           closure.distance
    FROM network_closure AS closure
    WHERE closure.descendant_network_id = candidate_network_id
    ORDER BY closure.distance, closure.ancestor_network_id
$$;

CREATE FUNCTION network_descendant_chain_raw(candidate_network_id BIGINT)
RETURNS TABLE(network_id BIGINT, distance_from_candidate INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
    SELECT closure.descendant_network_id,
           closure.distance
    FROM network_closure AS closure
    WHERE closure.ancestor_network_id = candidate_network_id
    ORDER BY closure.distance, closure.descendant_network_id
$$;

CREATE OR REPLACE FUNCTION network_descendant_chain(candidate_network_id BIGINT)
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
    )
    SELECT descendant.network_id,
           descendant.distance_from_candidate AS depth
    FROM authorized
    CROSS JOIN LATERAL network_descendant_chain_raw(authorized.id) AS descendant
    ORDER BY descendant.distance_from_candidate, descendant.network_id
$$;

CREATE FUNCTION maintain_network_closure()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
BEGIN
    -- Hierarchy writers already take this lock in their BEFORE trigger. Keep
    -- maintenance independently safe if trigger ordering changes later.
    PERFORM pg_advisory_xact_lock(1095649614, 1);

    IF TG_OP = 'INSERT' THEN
        IF NEW.parent_network_id IS NOT NULL AND NOT EXISTS (
            SELECT 1
            FROM network_closure AS parent_self
            WHERE parent_self.ancestor_network_id = NEW.parent_network_id
              AND parent_self.descendant_network_id = NEW.parent_network_id
              AND parent_self.distance = 0
        ) THEN
            RAISE EXCEPTION 'Network closure is missing the parent Network'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;

        INSERT INTO network_closure (
            ancestor_network_id,
            descendant_network_id,
            distance
        ) VALUES (NEW.id, NEW.id, 0);

        IF NEW.parent_network_id IS NOT NULL THEN
            INSERT INTO network_closure (
                ancestor_network_id,
                descendant_network_id,
                distance
            )
            SELECT ancestor.ancestor_network_id,
                   NEW.id,
                   ancestor.distance + 1
            FROM network_closure AS ancestor
            WHERE ancestor.descendant_network_id = NEW.parent_network_id;
        END IF;
        RETURN NULL;
    END IF;

    IF NEW.parent_network_id IS NOT DISTINCT FROM OLD.parent_network_id THEN
        RETURN NULL;
    END IF;

    IF NEW.parent_network_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM network_closure AS moved_descendant
        WHERE moved_descendant.ancestor_network_id = NEW.id
          AND moved_descendant.descendant_network_id = NEW.parent_network_id
    ) THEN
        RAISE EXCEPTION 'Network hierarchy cannot contain a cycle'
            USING ERRCODE = 'check_violation';
    END IF;

    -- Internal subtree paths remain valid. Remove only paths entering the
    -- subtree from its old external ancestors.
    WITH moved_subtree AS MATERIALIZED (
        SELECT closure.descendant_network_id
        FROM network_closure AS closure
        WHERE closure.ancestor_network_id = NEW.id
    ), old_external_ancestors AS MATERIALIZED (
        SELECT closure.ancestor_network_id
        FROM network_closure AS closure
        WHERE closure.descendant_network_id = NEW.id
          AND closure.ancestor_network_id <> NEW.id
    )
    DELETE FROM network_closure AS obsolete
    USING moved_subtree, old_external_ancestors
    WHERE obsolete.ancestor_network_id = old_external_ancestors.ancestor_network_id
      AND obsolete.descendant_network_id = moved_subtree.descendant_network_id;

    IF NEW.parent_network_id IS NOT NULL THEN
        -- The new parent's ancestors combine with every retained internal
        -- path from the moved root to produce the replacement external paths.
        INSERT INTO network_closure (
            ancestor_network_id,
            descendant_network_id,
            distance
        )
        SELECT new_ancestor.ancestor_network_id,
               moved_descendant.descendant_network_id,
               new_ancestor.distance + 1 + moved_descendant.distance
        FROM network_closure AS new_ancestor
        CROSS JOIN network_closure AS moved_descendant
        WHERE new_ancestor.descendant_network_id = NEW.parent_network_id
          AND moved_descendant.ancestor_network_id = NEW.id;
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER networks_maintain_closure
    AFTER INSERT OR UPDATE OF parent_network_id ON networks
    FOR EACH ROW EXECUTE FUNCTION maintain_network_closure();

REVOKE ALL ON FUNCTION rebuild_network_closure() FROM PUBLIC;
REVOKE ALL ON FUNCTION rebuild_network_closure() FROM app_runtime;
REVOKE ALL ON FUNCTION network_ancestor_chain_raw(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION network_ancestor_chain_raw(BIGINT) FROM app_runtime;
REVOKE ALL ON FUNCTION network_descendant_chain_raw(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION network_descendant_chain_raw(BIGINT) FROM app_runtime;
REVOKE ALL ON FUNCTION maintain_network_closure() FROM PUBLIC;
REVOKE ALL ON FUNCTION maintain_network_closure() FROM app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00020_network_closure_projection is an irreversible performance cutover';
END $$;
