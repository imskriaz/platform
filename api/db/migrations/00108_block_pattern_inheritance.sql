-- +migrate Up
-- Public inherited Pages may resolve a synchronized pattern owned by their
-- source Site. The reference is the narrow capability boundary; arbitrary
-- source patterns remain hidden by RLS.
DROP POLICY IF EXISTS block_pattern_site ON block_pattern;
CREATE POLICY block_pattern_site ON block_pattern USING (
    (app_network_matches(network_id) AND app_site_matches(site_id))
    OR EXISTS (
        SELECT 1 FROM page_block AS referenced
        JOIN post AS visible_post ON visible_post.network_id=referenced.network_id AND visible_post.site_id=referenced.site_id AND visible_post.id=referenced.post_id
        WHERE referenced.network_id=block_pattern.network_id AND referenced.site_id=block_pattern.site_id AND referenced.pattern_id=block_pattern.id
          AND visible_post.status='published' AND visible_post.visibility='public' AND visible_post.published_at <= NOW()
    )
) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
DROP POLICY IF EXISTS block_pattern_revision_site ON block_pattern_revision;
CREATE POLICY block_pattern_revision_site ON block_pattern_revision USING (
    (app_network_matches(network_id) AND app_site_matches(site_id))
    OR EXISTS (
        SELECT 1 FROM block_pattern AS pattern
        WHERE pattern.network_id=block_pattern_revision.network_id AND pattern.site_id=block_pattern_revision.site_id
          AND pattern.id=block_pattern_revision.pattern_id AND pattern.published_revision=block_pattern_revision.revision
    )
) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));

-- +migrate Down
DROP POLICY IF EXISTS block_pattern_site ON block_pattern;
CREATE POLICY block_pattern_site ON block_pattern USING (app_network_matches(network_id) AND app_site_matches(site_id)) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
DROP POLICY IF EXISTS block_pattern_revision_site ON block_pattern_revision;
CREATE POLICY block_pattern_revision_site ON block_pattern_revision USING (app_network_matches(network_id) AND app_site_matches(site_id)) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
