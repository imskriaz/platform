-- +migrate Up
CREATE FUNCTION validate_term_parent_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtextextended('term-parent:' || NEW.network_id || ':' || NEW.taxonomy, 0)
    );

    IF NEW.parent_term_id IS NOT NULL THEN
        IF NEW.parent_term_id = NEW.id THEN
            RAISE EXCEPTION 'term cannot be its own parent'
                USING ERRCODE = 'check_violation';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM term AS parent
            WHERE parent.network_id = NEW.network_id
              AND parent.id = NEW.parent_term_id
              AND parent.taxonomy = NEW.taxonomy
        ) THEN
            RAISE EXCEPTION 'term parent must use the same Network and taxonomy'
                USING ERRCODE = 'foreign_key_violation';
        END IF;

        IF EXISTS (
            WITH RECURSIVE ancestors AS (
                SELECT parent.id, parent.parent_term_id
                FROM term AS parent
                WHERE parent.network_id = NEW.network_id
                  AND parent.id = NEW.parent_term_id
                UNION
                SELECT parent.id, parent.parent_term_id
                FROM term AS parent
                JOIN ancestors AS child ON child.parent_term_id = parent.id
                WHERE parent.network_id = NEW.network_id
            )
            SELECT 1 FROM ancestors WHERE id = NEW.id
        ) THEN
            RAISE EXCEPTION 'term parent would create a cycle'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE'
       AND NEW.taxonomy IS DISTINCT FROM OLD.taxonomy
       AND EXISTS (
           SELECT 1 FROM term AS child
           WHERE child.network_id = NEW.network_id
             AND child.parent_term_id = NEW.id
       ) THEN
        RAISE EXCEPTION 'a term with children cannot change taxonomy'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER term_validate_parent_integrity
    BEFORE INSERT OR UPDATE OF parent_term_id, taxonomy ON term
    FOR EACH ROW EXECUTE FUNCTION validate_term_parent_integrity();

REVOKE ALL ON FUNCTION validate_term_parent_integrity() FROM PUBLIC;

-- +migrate Down
DROP TRIGGER term_validate_parent_integrity ON term;
DROP FUNCTION validate_term_parent_integrity();
