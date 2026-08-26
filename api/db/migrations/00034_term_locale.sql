-- +migrate Up
-- Taxonomy content is language-scoped just like Posts and Pages. Existing
-- terms belong to their Network's configured default language.

ALTER TABLE term ADD COLUMN locale VARCHAR(20);

UPDATE term
SET locale = network.default_locale
FROM networks AS network
WHERE network.id = term.network_id;

ALTER TABLE term
    ALTER COLUMN locale SET NOT NULL,
    ADD CONSTRAINT term_locale_valid
        CHECK (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$');

ALTER TABLE term DROP CONSTRAINT term_network_taxonomy_slug_unique;
ALTER TABLE term
    ADD CONSTRAINT term_network_taxonomy_locale_slug_unique
        UNIQUE (network_id, taxonomy, locale, slug);

DROP INDEX term_tree_idx;
CREATE INDEX term_tree_idx
    ON term (network_id, taxonomy, locale, parent_term_id, sort_order, id);

CREATE OR REPLACE FUNCTION enforce_term_origin()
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

    SELECT source.network_id, source.origin_term_id, source.taxonomy, source.locale
    INTO root_term
    FROM term AS source
    WHERE source.id = NEW.origin_term_id;

    IF root_term IS NULL
       OR root_term.origin_term_id <> NEW.origin_term_id
       OR root_term.network_id = NEW.network_id
       OR root_term.taxonomy <> NEW.taxonomy
       OR root_term.locale <> NEW.locale
       OR NOT EXISTS (
           SELECT 1
           FROM network_ancestor_chain(NEW.network_id) AS ancestor
           WHERE ancestor.network_id = root_term.network_id
       ) THEN
        RAISE EXCEPTION 'term origin is not an ancestor term in the same language'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER term_enforce_origin ON term;
CREATE TRIGGER term_enforce_origin
    BEFORE INSERT OR UPDATE OF origin_term_id, taxonomy, locale ON term
    FOR EACH ROW EXECUTE FUNCTION enforce_term_origin();

CREATE FUNCTION prevent_term_locale_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.locale IS DISTINCT FROM OLD.locale THEN
        RAISE EXCEPTION 'a term language is immutable'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER term_prevent_locale_change
    BEFORE UPDATE OF locale ON term
    FOR EACH ROW EXECUTE FUNCTION prevent_term_locale_change();

CREATE OR REPLACE FUNCTION validate_term_parent_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtextextended('term-parent:' || NEW.network_id || ':' || NEW.taxonomy || ':' || NEW.locale, 0)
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
              AND parent.locale = NEW.locale
        ) THEN
            RAISE EXCEPTION 'term parent must use the same Network, taxonomy, and language'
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
       AND (NEW.taxonomy IS DISTINCT FROM OLD.taxonomy OR NEW.locale IS DISTINCT FROM OLD.locale)
       AND EXISTS (
           SELECT 1 FROM term AS child
           WHERE child.network_id = NEW.network_id
             AND child.parent_term_id = NEW.id
       ) THEN
        RAISE EXCEPTION 'a term with children cannot change taxonomy or language'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER term_validate_parent_integrity ON term;
CREATE TRIGGER term_validate_parent_integrity
    BEFORE INSERT OR UPDATE OF parent_term_id, taxonomy, locale ON term
    FOR EACH ROW EXECUTE FUNCTION validate_term_parent_integrity();

CREATE FUNCTION validate_term_relationship_locale()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    target_network_id BIGINT;
    target_term_id BIGINT;
    target_post_id BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'term_relationship' THEN
        target_network_id := NEW.network_id;
        target_term_id := NEW.term_id;
        target_post_id := NEW.post_id;
    ELSIF TG_TABLE_NAME = 'post' THEN
        IF NEW.locale IS NOT DISTINCT FROM OLD.locale THEN
            RETURN NEW;
        END IF;
        IF EXISTS (
            SELECT 1
            FROM term_relationship AS relationship
            JOIN term ON term.id = relationship.term_id
                         AND term.network_id = relationship.network_id
            WHERE relationship.network_id = NEW.network_id
              AND relationship.post_id = NEW.id
              AND term.locale <> NEW.locale
        ) THEN
            RAISE EXCEPTION 'post and term relationship languages differ'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    ELSE
        IF NEW.locale IS NOT DISTINCT FROM OLD.locale THEN
            RETURN NEW;
        END IF;
        IF EXISTS (
            SELECT 1
            FROM term_relationship AS relationship
            JOIN post ON post.id = relationship.post_id
                         AND post.network_id = relationship.network_id
            WHERE relationship.network_id = NEW.network_id
              AND relationship.term_id = NEW.id
              AND post.locale <> NEW.locale
        ) THEN
            RAISE EXCEPTION 'post and term relationship languages differ'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM term
        JOIN post ON post.network_id = term.network_id
        WHERE term.network_id = target_network_id
          AND term.id = target_term_id
          AND post.id = target_post_id
          AND term.locale <> post.locale
    ) THEN
        RAISE EXCEPTION 'post and term relationship languages differ'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER term_relationship_validate_locale
    AFTER INSERT OR UPDATE OF network_id, term_id, post_id ON term_relationship
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION validate_term_relationship_locale();

CREATE CONSTRAINT TRIGGER post_validate_term_relationship_locale
    AFTER UPDATE OF locale ON post
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION validate_term_relationship_locale();

CREATE CONSTRAINT TRIGGER term_validate_post_relationship_locale
    AFTER UPDATE OF locale ON term
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION validate_term_relationship_locale();

REVOKE ALL ON FUNCTION prevent_term_locale_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION validate_term_relationship_locale() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION prevent_term_locale_change() TO app_runtime;
GRANT EXECUTE ON FUNCTION validate_term_relationship_locale() TO app_runtime;

-- +migrate Down
DROP TRIGGER term_validate_post_relationship_locale ON term;
DROP TRIGGER post_validate_term_relationship_locale ON post;
DROP TRIGGER term_relationship_validate_locale ON term_relationship;
DROP FUNCTION validate_term_relationship_locale();
DROP TRIGGER term_prevent_locale_change ON term;
DROP FUNCTION prevent_term_locale_change();
DROP TRIGGER term_enforce_origin ON term;
DROP FUNCTION enforce_term_origin();
DROP TRIGGER term_validate_parent_integrity ON term;
DROP FUNCTION validate_term_parent_integrity();
ALTER TABLE term DROP CONSTRAINT term_network_taxonomy_locale_slug_unique;
ALTER TABLE term DROP CONSTRAINT term_locale_valid;
DROP INDEX term_tree_idx;
ALTER TABLE term DROP COLUMN locale;
ALTER TABLE term
    ADD CONSTRAINT term_network_taxonomy_slug_unique UNIQUE (network_id, taxonomy, slug);
CREATE INDEX term_tree_idx ON term (network_id, taxonomy, parent_term_id, sort_order, id);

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
           SELECT 1 FROM network_ancestor_chain(NEW.network_id) AS ancestor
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
            SELECT 1 FROM term AS parent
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
                WHERE parent.network_id = NEW.network_id AND parent.id = NEW.parent_term_id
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
           WHERE child.network_id = NEW.network_id AND child.parent_term_id = NEW.id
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

REVOKE ALL ON FUNCTION enforce_term_origin() FROM PUBLIC;
REVOKE ALL ON FUNCTION validate_term_parent_integrity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enforce_term_origin() TO app_runtime;
GRANT EXECUTE ON FUNCTION validate_term_parent_integrity() TO app_runtime;
