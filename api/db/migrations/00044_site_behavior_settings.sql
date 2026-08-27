-- +migrate Up
-- WordPress-parity Site behavior is relational and typed. Customer-visible
-- Page and image choices extend the existing Site presentation authority.

CREATE TABLE site_behavior_settings (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    time_format VARCHAR(40) NOT NULL DEFAULT 'g:i a',
    week_starts_on SMALLINT NOT NULL DEFAULT 1 CHECK (week_starts_on BETWEEN 0 AND 6),
    default_post_category_term_id BIGINT,
    default_post_format VARCHAR(20) NOT NULL DEFAULT 'standard'
        CHECK (default_post_format IN (
            'standard', 'aside', 'gallery', 'link', 'image', 'quote',
            'status', 'video', 'audio', 'chat'
        )),
    posts_per_page SMALLINT NOT NULL DEFAULT 10 CHECK (posts_per_page BETWEEN 1 AND 100),
    search_engine_visibility BOOLEAN NOT NULL DEFAULT TRUE,
    comments_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    comment_thread_depth SMALLINT NOT NULL DEFAULT 5 CHECK (comment_thread_depth BETWEEN 1 AND 8),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (network_id, site_id),
    CONSTRAINT site_behavior_settings_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_behavior_settings_category_fk FOREIGN KEY (default_post_category_term_id, network_id)
        REFERENCES term(id, network_id) ON DELETE SET NULL (default_post_category_term_id)
        ON UPDATE CASCADE
);

CREATE FUNCTION validate_site_behavior_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.default_post_category_term_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM term
        WHERE id = NEW.default_post_category_term_id
          AND network_id = NEW.network_id
          AND taxonomy = 'category'
          AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'default Post Category must be an active Category in the Site Network';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER site_behavior_settings_validate
    BEFORE INSERT OR UPDATE ON site_behavior_settings
    FOR EACH ROW EXECUTE FUNCTION validate_site_behavior_settings();
CREATE TRIGGER site_behavior_settings_updated_at
    BEFORE UPDATE ON site_behavior_settings
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE FUNCTION clear_unavailable_default_post_category()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.taxonomy = 'category' AND OLD.status = 'active'
       AND (NEW.taxonomy <> 'category' OR NEW.status <> 'active') THEN
        UPDATE site_behavior_settings
        SET default_post_category_term_id = NULL
        WHERE network_id = OLD.network_id
          AND default_post_category_term_id = OLD.id;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER term_clear_unavailable_default_post_category
    BEFORE UPDATE OF taxonomy, status ON term
    FOR EACH ROW EXECUTE FUNCTION clear_unavailable_default_post_category();

INSERT INTO site_behavior_settings (network_id, site_id)
SELECT network_id, id FROM sites;

ALTER TABLE site_behavior_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_behavior_settings_scope ON site_behavior_settings FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
ALTER TABLE site_behavior_settings FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON site_behavior_settings TO app_runtime;

CREATE FUNCTION effective_site_search_engine_visibility(p_network_id BIGINT, p_site_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((
        SELECT search_engine_visibility
        FROM site_behavior_settings
        WHERE network_id = p_network_id AND site_id = p_site_id
    ), TRUE);
$$;
REVOKE ALL ON FUNCTION effective_site_search_engine_visibility(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_site_search_engine_visibility(BIGINT, BIGINT) TO app_runtime;

CREATE FUNCTION enforce_site_comment_behavior()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    comments_allowed BOOLEAN;
    maximum_depth SMALLINT;
    ancestor_count INTEGER;
BEGIN
    SELECT comments_enabled, comment_thread_depth
    INTO comments_allowed, maximum_depth
    FROM site_behavior_settings
    WHERE network_id = NEW.network_id AND site_id = NEW.site_id;
    IF COALESCE(comments_allowed, TRUE) = FALSE THEN
        RAISE EXCEPTION 'comments are disabled for this Site';
    END IF;
    IF NEW.parent_comment_id IS NULL THEN
        RETURN NEW;
    END IF;
    WITH RECURSIVE ancestors AS (
        SELECT parent.parent_comment_id, 1 AS depth
        FROM comment AS parent
        WHERE parent.id = NEW.parent_comment_id
          AND parent.network_id = NEW.network_id
          AND parent.site_id = NEW.site_id
          AND parent.post_id = NEW.post_id
        UNION ALL
        SELECT parent.parent_comment_id, ancestors.depth + 1
        FROM ancestors
        JOIN comment AS parent ON parent.id = ancestors.parent_comment_id
          AND parent.network_id = NEW.network_id
          AND parent.site_id = NEW.site_id
          AND parent.post_id = NEW.post_id
        WHERE ancestors.depth < 8
    )
    SELECT COALESCE(MAX(depth), 0) INTO ancestor_count FROM ancestors;
    IF ancestor_count > COALESCE(maximum_depth, 5) THEN
        RAISE EXCEPTION 'comment thread depth exceeds the Site setting';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER comment_enforce_site_behavior
    BEFORE INSERT ON comment
    FOR EACH ROW EXECUTE FUNCTION enforce_site_comment_behavior();
REVOKE ALL ON FUNCTION enforce_site_comment_behavior() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enforce_site_comment_behavior() TO app_runtime;

ALTER TABLE site_presentation
    ADD COLUMN cover_asset_id BIGINT,
    ADD COLUMN posts_post_id BIGINT,
    ADD COLUMN privacy_policy_post_id BIGINT,
    ADD CONSTRAINT site_presentation_cover_fk
        FOREIGN KEY (cover_asset_id, network_id, site_id)
        REFERENCES assets(id, network_id, site_id)
        ON DELETE SET NULL (cover_asset_id) ON UPDATE CASCADE,
    ADD CONSTRAINT site_presentation_posts_fk
        FOREIGN KEY (posts_post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT site_presentation_privacy_fk
        FOREIGN KEY (privacy_policy_post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT site_presentation_distinct_home_posts CHECK (
        homepage_post_id IS NULL OR posts_post_id IS NULL OR homepage_post_id <> posts_post_id
    );

CREATE FUNCTION validate_site_presentation_references()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.cover_asset_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM assets
        WHERE id = NEW.cover_asset_id
          AND network_id = NEW.network_id
          AND site_id = NEW.site_id
          AND status = 'active'
          AND mime_type LIKE 'image/%'
    ) THEN
        RAISE EXCEPTION 'Site cover must be an active image from the Site Media Library';
    END IF;
    IF NEW.homepage_post_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM post WHERE id = NEW.homepage_post_id
          AND network_id = NEW.network_id AND site_id = NEW.site_id
          AND post_type = 'page' AND status = 'published'
    ) THEN
        RAISE EXCEPTION 'Home Page must be a published Page from the Site';
    END IF;
    IF NEW.posts_post_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM post WHERE id = NEW.posts_post_id
          AND network_id = NEW.network_id AND site_id = NEW.site_id
          AND post_type = 'page' AND status = 'published'
    ) THEN
        RAISE EXCEPTION 'Posts Page must be a published Page from the Site';
    END IF;
    IF NEW.privacy_policy_post_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM post WHERE id = NEW.privacy_policy_post_id
          AND network_id = NEW.network_id AND site_id = NEW.site_id
          AND post_type = 'page' AND status = 'published'
    ) THEN
        RAISE EXCEPTION 'Privacy Policy Page must be a published Page from the Site';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER site_presentation_validate_references
    BEFORE INSERT OR UPDATE OF cover_asset_id, homepage_post_id, posts_post_id,
        privacy_policy_post_id, network_id, site_id ON site_presentation
    FOR EACH ROW EXECUTE FUNCTION validate_site_presentation_references();

CREATE OR REPLACE FUNCTION clear_deleted_homepage()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE site_presentation
    SET homepage_mode = CASE WHEN homepage_post_id = OLD.id THEN 'latest_posts' ELSE homepage_mode END,
        homepage_post_id = CASE WHEN homepage_post_id = OLD.id THEN NULL ELSE homepage_post_id END,
        posts_post_id = CASE WHEN posts_post_id = OLD.id THEN NULL ELSE posts_post_id END,
        privacy_policy_post_id = CASE WHEN privacy_policy_post_id = OLD.id THEN NULL ELSE privacy_policy_post_id END
    WHERE network_id = OLD.network_id
      AND site_id = OLD.site_id
      AND OLD.id IN (homepage_post_id, posts_post_id, privacy_policy_post_id);
    RETURN OLD;
END;
$$;

CREATE FUNCTION clear_unpublished_presentation_page()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.post_type = 'page' AND OLD.status = 'published'
       AND (NEW.post_type <> 'page' OR NEW.status <> 'published') THEN
        UPDATE site_presentation
        SET homepage_mode = CASE WHEN homepage_post_id = OLD.id THEN 'latest_posts' ELSE homepage_mode END,
            homepage_post_id = CASE WHEN homepage_post_id = OLD.id THEN NULL ELSE homepage_post_id END,
            posts_post_id = CASE WHEN posts_post_id = OLD.id THEN NULL ELSE posts_post_id END,
            privacy_policy_post_id = CASE WHEN privacy_policy_post_id = OLD.id THEN NULL ELSE privacy_policy_post_id END
        WHERE network_id = OLD.network_id
          AND site_id = OLD.site_id
          AND OLD.id IN (homepage_post_id, posts_post_id, privacy_policy_post_id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER post_clear_unpublished_presentation_page
    BEFORE UPDATE OF post_type, status ON post
    FOR EACH ROW EXECUTE FUNCTION clear_unpublished_presentation_page();

-- +migrate Down
DROP TRIGGER post_clear_unpublished_presentation_page ON post;
DROP FUNCTION clear_unpublished_presentation_page();
DROP TRIGGER site_presentation_validate_references ON site_presentation;
DROP FUNCTION validate_site_presentation_references();
ALTER TABLE site_presentation
    DROP CONSTRAINT site_presentation_distinct_home_posts,
    DROP CONSTRAINT site_presentation_privacy_fk,
    DROP CONSTRAINT site_presentation_posts_fk,
    DROP CONSTRAINT site_presentation_cover_fk,
    DROP COLUMN privacy_policy_post_id,
    DROP COLUMN posts_post_id,
    DROP COLUMN cover_asset_id;
CREATE OR REPLACE FUNCTION clear_deleted_homepage()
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
DROP FUNCTION effective_site_search_engine_visibility(BIGINT, BIGINT);
DROP TRIGGER comment_enforce_site_behavior ON comment;
DROP FUNCTION enforce_site_comment_behavior();
DROP TRIGGER term_clear_unavailable_default_post_category ON term;
DROP FUNCTION clear_unavailable_default_post_category();
DROP TABLE site_behavior_settings;
DROP FUNCTION validate_site_behavior_settings();
