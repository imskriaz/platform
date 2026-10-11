-- +migrate Up
-- Keep the existing guarded ancestry authority, but expose its set so Term RLS
-- can evaluate it once per statement instead of once per candidate Term row.
CREATE FUNCTION app_network_ancestor_ids()
RETURNS SETOF BIGINT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT ancestor.network_id
    FROM network_ancestor_chain(
        CASE
            WHEN NULLIF(current_setting('app.network_id', TRUE), '') ~ '^[1-9][0-9]*$'
            THEN NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT
            ELSE NULL
        END
    ) AS ancestor
$$;

REVOKE ALL ON FUNCTION app_network_ancestor_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_network_ancestor_ids() TO app_runtime;

CREATE OR REPLACE FUNCTION app_network_ancestor_matches(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM app_network_ancestor_ids() AS ancestor(network_id)
        WHERE ancestor.network_id = candidate_network_id
    )
$$;

ALTER POLICY term_read ON term USING (
    app_is_platform_admin()
    OR network_id IN (SELECT app_network_ancestor_ids())
    OR EXISTS (
        SELECT 1 FROM term_relationship AS relation
        WHERE relation.network_id = term.network_id AND relation.term_id = term.id
    )
);

-- +migrate Down
ALTER POLICY term_read ON term USING (
    app_is_platform_admin()
    OR app_network_ancestor_matches(network_id)
    OR EXISTS (
        SELECT 1 FROM term_relationship AS relation
        WHERE relation.network_id = term.network_id AND relation.term_id = term.id
    )
);

CREATE OR REPLACE FUNCTION app_network_ancestor_matches(candidate_network_id BIGINT)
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
            FROM network_ancestor_chain(NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT) AS ancestor
            WHERE ancestor.network_id = candidate_network_id
        )
        ELSE FALSE
    END
$$;

DROP FUNCTION app_network_ancestor_ids();
