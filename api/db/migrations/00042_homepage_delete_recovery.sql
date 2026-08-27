-- +migrate Up
-- Deleting a Page selected as the homepage returns the Site to its safe
-- latest-posts default before the homepage foreign key is enforced.

CREATE FUNCTION clear_deleted_homepage()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE site_presentation
    SET homepage_mode = 'latest_posts', homepage_post_id = NULL
    WHERE network_id = OLD.network_id AND site_id = OLD.site_id AND homepage_post_id = OLD.id;
    RETURN OLD;
END;
$$;

CREATE TRIGGER post_clear_deleted_homepage BEFORE DELETE ON post
    FOR EACH ROW EXECUTE FUNCTION clear_deleted_homepage();

-- +migrate Down
DROP TRIGGER post_clear_deleted_homepage ON post;
DROP FUNCTION clear_deleted_homepage();
