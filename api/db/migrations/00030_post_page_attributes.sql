-- +migrate Up
ALTER TABLE post
    ADD COLUMN menu_order INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT post_menu_order_bounded CHECK (menu_order BETWEEN 0 AND 1000000);

CREATE INDEX post_parent_order_idx
    ON post (network_id, site_id, post_type, parent_post_id, menu_order, title, id);

CREATE FUNCTION validate_post_parent_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtextextended('post-parent:' || NEW.network_id || ':' || NEW.site_id, 0)
    );

    IF NEW.parent_post_id IS NOT NULL THEN
        IF NEW.parent_post_id = NEW.id THEN
            RAISE EXCEPTION 'post cannot be its own parent'
                USING ERRCODE = 'check_violation';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM post AS parent
            WHERE parent.network_id = NEW.network_id
              AND parent.site_id = NEW.site_id
              AND parent.id = NEW.parent_post_id
              AND parent.post_type = NEW.post_type
              AND parent.locale = NEW.locale
        ) THEN
            RAISE EXCEPTION 'post parent must use the same Site, post type, and locale'
                USING ERRCODE = 'foreign_key_violation';
        END IF;

        IF EXISTS (
            WITH RECURSIVE ancestors AS (
                SELECT parent.id, parent.parent_post_id
                FROM post AS parent
                WHERE parent.network_id = NEW.network_id
                  AND parent.site_id = NEW.site_id
                  AND parent.id = NEW.parent_post_id
                UNION
                SELECT parent.id, parent.parent_post_id
                FROM post AS parent
                JOIN ancestors AS child ON child.parent_post_id = parent.id
                WHERE parent.network_id = NEW.network_id
                  AND parent.site_id = NEW.site_id
            )
            SELECT 1 FROM ancestors WHERE id = NEW.id
        ) THEN
            RAISE EXCEPTION 'post parent would create a cycle'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE'
       AND (NEW.post_type IS DISTINCT FROM OLD.post_type OR NEW.locale IS DISTINCT FROM OLD.locale)
       AND EXISTS (
           SELECT 1
           FROM post AS child
           WHERE child.network_id = NEW.network_id
             AND child.site_id = NEW.site_id
             AND child.parent_post_id = NEW.id
       ) THEN
        RAISE EXCEPTION 'a post with children cannot change post type or locale'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER post_validate_parent_integrity
    BEFORE INSERT OR UPDATE OF parent_post_id, post_type, locale ON post
    FOR EACH ROW EXECUTE FUNCTION validate_post_parent_integrity();

REVOKE ALL ON FUNCTION validate_post_parent_integrity() FROM PUBLIC;

-- +migrate Down
DROP TRIGGER post_validate_parent_integrity ON post;
DROP FUNCTION validate_post_parent_integrity();
DROP INDEX post_parent_order_idx;
ALTER TABLE post DROP CONSTRAINT post_menu_order_bounded;
ALTER TABLE post DROP COLUMN menu_order;
