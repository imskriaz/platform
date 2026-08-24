-- +migrate Up
-- A post keeps one immutable identity across Network descendants. Root rows
-- identify themselves; a child override points at that root identity.

ALTER TABLE post ADD COLUMN origin_post_id BIGINT;
UPDATE post SET origin_post_id = id;
ALTER TABLE post ALTER COLUMN origin_post_id SET NOT NULL;

ALTER TABLE post
    ADD CONSTRAINT post_origin_fk
        FOREIGN KEY (origin_post_id) REFERENCES post(id)
        ON UPDATE RESTRICT ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT post_network_origin_unique
        UNIQUE (network_id, site_id, origin_post_id);

CREATE INDEX post_origin_lookup_idx
    ON post (origin_post_id, network_id, site_id);

CREATE FUNCTION enforce_post_origin()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    root_post RECORD;
    target_surface VARCHAR(20);
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.origin_post_id IS DISTINCT FROM OLD.origin_post_id THEN
        RAISE EXCEPTION 'a post origin is immutable'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.origin_post_id IS NULL THEN
        NEW.origin_post_id := NEW.id;
    END IF;
    IF NEW.origin_post_id = NEW.id THEN
        RETURN NEW;
    END IF;

    SELECT source.network_id,
           source.site_id,
           source.post_type,
           source.origin_post_id,
           source.status,
           source.visibility,
           source.published_at,
           source_site.surface
    INTO root_post
    FROM post AS source
    JOIN sites AS source_site
      ON source_site.network_id = source.network_id
     AND source_site.id = source.site_id
    WHERE source.id = NEW.origin_post_id;

    SELECT site.surface
    INTO target_surface
    FROM sites AS site
    WHERE site.network_id = NEW.network_id
      AND site.id = NEW.site_id;

    IF root_post IS NULL
       OR root_post.origin_post_id <> NEW.origin_post_id
       OR root_post.network_id = NEW.network_id
       OR root_post.post_type <> NEW.post_type
       OR root_post.surface IS DISTINCT FROM target_surface
       OR root_post.status <> 'published'
       OR root_post.visibility <> 'public'
       OR root_post.published_at IS NULL
       OR root_post.published_at > NOW()
       OR NOT EXISTS (
           SELECT 1
           FROM network_ancestor_chain(NEW.network_id) AS ancestor
           WHERE ancestor.network_id = root_post.network_id
       ) THEN
        RAISE EXCEPTION 'post origin is not an inheritable ancestor post'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER post_enforce_origin
    BEFORE INSERT OR UPDATE OF origin_post_id ON post
    FOR EACH ROW EXECUTE FUNCTION enforce_post_origin();

-- Public inheritance is deliberately narrow at the RLS boundary. Unpublished
-- or private ancestor content remains invisible outside its exact owning Site.
DROP POLICY IF EXISTS post_site_read ON post;
CREATE POLICY post_site_read ON post FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND (
                app_site_matches(site_id)
                OR (
                    status = 'published'
                    AND visibility = 'public'
                    AND published_at <= NOW()
                    AND EXISTS (
                        SELECT 1
                        FROM post_distribution AS distribution
                        WHERE distribution.network_id = post.network_id
                          AND distribution.site_id = post.site_id
                          AND distribution.post_id = post.id
                          AND distribution.target_site_id::TEXT = current_setting('app.site_id', TRUE)
                    )
                )
            )
        )
        OR (
            status = 'published'
            AND visibility = 'public'
            AND published_at <= NOW()
            AND EXISTS (
                SELECT 1
                FROM network_ancestor_chain(NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT) AS ancestor
                JOIN sites AS source_site
                  ON source_site.network_id = ancestor.network_id
                 AND source_site.id = post.site_id
                 AND source_site.status = 'active'
                JOIN sites AS target_site
                  ON target_site.network_id::TEXT = current_setting('app.network_id', TRUE)
                 AND target_site.id::TEXT = current_setting('app.site_id', TRUE)
                 AND target_site.status = 'active'
                 AND target_site.surface = source_site.surface
                WHERE ancestor.network_id = post.network_id
                  AND ancestor.network_id::TEXT <> current_setting('app.network_id', TRUE)
            )
        )
    );

DROP POLICY IF EXISTS page_block_site_read ON page_block;
CREATE POLICY page_block_site_read ON page_block FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
        OR EXISTS (
            SELECT 1
            FROM post AS visible_post
            WHERE visible_post.network_id = page_block.network_id
              AND visible_post.site_id = page_block.site_id
              AND visible_post.id = page_block.post_id
              AND visible_post.status = 'published'
              AND visible_post.visibility = 'public'
              AND visible_post.published_at <= NOW()
        )
    );

DROP POLICY IF EXISTS term_relationship_network_access ON term_relationship;
CREATE POLICY term_relationship_read ON term_relationship FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(network_id)
        OR EXISTS (
            SELECT 1
            FROM post AS visible_post
            WHERE visible_post.network_id = term_relationship.network_id
              AND visible_post.id = term_relationship.post_id
              AND visible_post.status = 'published'
              AND visible_post.visibility = 'public'
              AND visible_post.published_at <= NOW()
        )
    );
CREATE POLICY term_relationship_write ON term_relationship FOR ALL
    USING (app_is_platform_admin() OR app_network_matches(network_id))
    WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id));

DROP POLICY IF EXISTS term_network_access ON term;
CREATE POLICY term_read ON term FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(network_id)
        OR EXISTS (
            SELECT 1
            FROM term_relationship AS relation
            WHERE relation.network_id = term.network_id
              AND relation.term_id = term.id
        )
    );
CREATE POLICY term_write ON term FOR ALL
    USING (app_is_platform_admin() OR app_network_matches(network_id))
    WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id));

-- The function is the one read authority for public post resolution. The
-- nearest Network row for an origin wins. Same-Network distribution remains
-- an independent, explicit way to include content from another local Site.
CREATE FUNCTION effective_published_site_posts(
    target_network_id BIGINT,
    target_site_id BIGINT
)
RETURNS TABLE(
    post_id BIGINT,
    source_network_id BIGINT,
    source_site_id BIGINT,
    origin_post_id BIGINT,
    inheritance_depth INTEGER
)
LANGUAGE SQL
STABLE
SET search_path = pg_catalog, public
AS $$
    WITH target AS (
        SELECT site.network_id, site.id, site.surface
        FROM sites AS site
        WHERE site.network_id = target_network_id
          AND site.id = target_site_id
          AND site.status = 'active'
          AND (
              app_is_platform_admin()
              OR (
                  app_network_matches(target_network_id)
                  AND app_site_matches(target_site_id)
              )
          )
    ), ancestry AS (
        SELECT ancestor.network_id,
               ancestor.depth,
               MAX(ancestor.depth) OVER () AS target_depth
        FROM target
        CROSS JOIN LATERAL network_ancestor_chain(target.network_id) AS ancestor
    ), inherited AS (
        SELECT candidate.id AS post_id,
               candidate.network_id AS source_network_id,
               candidate.site_id AS source_site_id,
               candidate.origin_post_id,
               ancestry.depth AS inheritance_depth,
               2 AS site_priority,
               candidate.status,
               candidate.visibility,
               candidate.published_at
        FROM target
        JOIN ancestry ON TRUE
        JOIN sites AS source_site
          ON source_site.network_id = ancestry.network_id
         AND source_site.status = 'active'
         AND (
             (ancestry.network_id = target.network_id AND source_site.id = target.id)
             OR (
                 ancestry.network_id <> target.network_id
                 AND source_site.surface = target.surface
             )
         )
        JOIN post AS candidate
          ON candidate.network_id = source_site.network_id
         AND candidate.site_id = source_site.id
    ), distributed AS (
        SELECT candidate.id AS post_id,
               candidate.network_id AS source_network_id,
               candidate.site_id AS source_site_id,
               candidate.origin_post_id,
               ancestry.depth AS inheritance_depth,
               1 AS site_priority,
               candidate.status,
               candidate.visibility,
               candidate.published_at
        FROM target
        JOIN ancestry ON ancestry.network_id = target.network_id
        JOIN post_distribution AS distribution
          ON distribution.network_id = target.network_id
         AND distribution.target_site_id = target.id
        JOIN post AS candidate
          ON candidate.network_id = distribution.network_id
         AND candidate.site_id = distribution.site_id
         AND candidate.id = distribution.post_id
        WHERE candidate.status = 'published'
          AND candidate.visibility = 'public'
          AND candidate.published_at <= NOW()
    ), ranked AS (
        SELECT inherited.* FROM inherited
        UNION ALL
        SELECT distributed.* FROM distributed
    ), selected AS (
        SELECT DISTINCT ON (ranked.origin_post_id)
               ranked.*
        FROM ranked
        ORDER BY ranked.origin_post_id,
                 ranked.inheritance_depth DESC,
                 ranked.site_priority DESC,
                 ranked.post_id DESC
    )
    SELECT selected.post_id,
           selected.source_network_id,
           selected.source_site_id,
           selected.origin_post_id,
           selected.inheritance_depth
    FROM selected
    WHERE selected.status = 'published'
      AND selected.visibility = 'public'
      AND selected.published_at <= NOW()
    ORDER BY selected.origin_post_id
$$;

REVOKE ALL ON FUNCTION enforce_post_origin() FROM PUBLIC;
REVOKE ALL ON FUNCTION effective_published_site_posts(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enforce_post_origin() TO app_runtime;
GRANT EXECUTE ON FUNCTION effective_published_site_posts(BIGINT, BIGINT) TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00014_content_hierarchy is an irreversible authority cutover';
END $$;
