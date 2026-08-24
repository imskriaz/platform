-- +migrate Up
-- Taxonomy terms keep one immutable identity across Network descendants, just
-- like inherited posts. A local materialization points at the root term while
-- retaining an exact-Network relationship row for foreign-key and RLS safety.

ALTER TABLE term ADD COLUMN origin_term_id BIGINT;
UPDATE term SET origin_term_id = id;
ALTER TABLE term ALTER COLUMN origin_term_id SET NOT NULL;

ALTER TABLE term
    ADD CONSTRAINT term_origin_fk
        FOREIGN KEY (origin_term_id) REFERENCES term(id)
        ON UPDATE RESTRICT ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT term_network_origin_unique
        UNIQUE (network_id, origin_term_id);

CREATE INDEX term_origin_lookup_idx
    ON term (origin_term_id, network_id, taxonomy);

CREATE FUNCTION enforce_term_origin()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    root_term RECORD;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.origin_term_id IS DISTINCT FROM OLD.origin_term_id THEN
        RAISE EXCEPTION 'a term origin is immutable'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.origin_term_id IS NULL THEN
        NEW.origin_term_id := NEW.id;
    END IF;
    IF NEW.origin_term_id = NEW.id THEN
        RETURN NEW;
    END IF;

    SELECT source.network_id, source.origin_term_id, source.taxonomy
    INTO root_term
    FROM term AS source
    WHERE source.id = NEW.origin_term_id;

    IF root_term IS NULL
       OR root_term.origin_term_id <> NEW.origin_term_id
       OR root_term.network_id = NEW.network_id
       OR root_term.taxonomy <> NEW.taxonomy
       OR NOT EXISTS (
           SELECT 1
           FROM network_ancestor_chain(NEW.network_id) AS ancestor
           WHERE ancestor.network_id = root_term.network_id
       ) THEN
        RAISE EXCEPTION 'term origin is not an ancestor term'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER term_enforce_origin
    BEFORE INSERT OR UPDATE OF origin_term_id ON term
    FOR EACH ROW EXECUTE FUNCTION enforce_term_origin();

-- Resolve every identity only after considering all ancestor directives. An
-- inactive descendant row intentionally masks an active ancestor row.
CREATE FUNCTION effective_network_terms(target_network_id BIGINT)
RETURNS TABLE(
    term_id BIGINT,
    source_network_id BIGINT,
    origin_term_id BIGINT,
    inheritance_depth INTEGER
)
LANGUAGE SQL
STABLE
SET search_path = pg_catalog, public
AS $$
    WITH candidates AS (
        SELECT candidate.id AS term_id,
               candidate.network_id AS source_network_id,
               candidate.origin_term_id,
               ancestor.depth AS inheritance_depth
        FROM network_ancestor_chain(target_network_id) AS ancestor
        JOIN term AS candidate ON candidate.network_id = ancestor.network_id
    )
    SELECT DISTINCT ON (candidate.origin_term_id)
           candidate.term_id,
           candidate.source_network_id,
           candidate.origin_term_id,
           candidate.inheritance_depth
    FROM candidates AS candidate
    ORDER BY candidate.origin_term_id,
             candidate.inheritance_depth DESC,
             candidate.term_id DESC
$$;

DROP POLICY term_read ON term;
CREATE POLICY term_read ON term FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_ancestor_matches(network_id)
        OR EXISTS (
            SELECT 1
            FROM term_relationship AS relation
            WHERE relation.network_id = term.network_id
              AND relation.term_id = term.id
        )
    );

-- Coordinate term materialization with the existing Network reparent lock.
CREATE TRIGGER term_lock_network_hierarchy
    BEFORE INSERT OR UPDATE OR DELETE ON term
    FOR EACH STATEMENT EXECUTE FUNCTION lock_network_hierarchy_dependency_write();

CREATE FUNCTION enforce_term_origin_reparent_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    moved_network_ids BIGINT[];
    new_ancestor_network_ids BIGINT[];
BEGIN
    IF NEW.parent_network_id IS NOT DISTINCT FROM OLD.parent_network_id THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(1095649614, 1);

    SELECT COALESCE(ARRAY_AGG(descendant.network_id), ARRAY[]::BIGINT[])
    INTO moved_network_ids
    FROM network_descendant_chain(NEW.id) AS descendant;

    SELECT COALESCE(ARRAY_AGG(ancestor.network_id), ARRAY[]::BIGINT[])
    INTO new_ancestor_network_ids
    FROM network_ancestor_chain(NEW.parent_network_id) AS ancestor;

    IF EXISTS (
        SELECT 1
        FROM term AS child_term
        JOIN term AS origin_term ON origin_term.id = child_term.origin_term_id
        WHERE child_term.network_id = ANY(moved_network_ids)
          AND child_term.origin_term_id <> child_term.id
          AND NOT (
              origin_term.network_id = ANY(moved_network_ids)
              OR origin_term.network_id = ANY(new_ancestor_network_ids)
          )
    ) THEN
        RAISE EXCEPTION 'Network reparent would invalidate inherited data: term_origin'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER networks_enforce_term_origin_reparent_integrity
    BEFORE UPDATE OF parent_network_id ON networks
    FOR EACH ROW EXECUTE FUNCTION enforce_term_origin_reparent_integrity();

REVOKE ALL ON FUNCTION enforce_term_origin() FROM PUBLIC;
REVOKE ALL ON FUNCTION effective_network_terms(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_term_origin_reparent_integrity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enforce_term_origin() TO app_runtime;
GRANT EXECUTE ON FUNCTION effective_network_terms(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION enforce_term_origin_reparent_integrity() TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00021_inherited_content_identity is an irreversible authority cutover';
END $$;
