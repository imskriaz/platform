-- +migrate Up

-- Site-owned content must never be visible merely because the request is in
-- the same Network. The distribution exception is deliberately limited to a
-- published public post's blocks on its target Site.
DROP POLICY IF EXISTS post_network_access ON post;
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
                        SELECT 1 FROM post_distribution distribution
                        WHERE distribution.network_id = post.network_id
                          AND distribution.site_id = post.site_id
                          AND distribution.post_id = post.id
                          AND distribution.target_site_id::TEXT = current_setting('app.site_id', TRUE)
                    )
                )
            )
        )
    )
;
CREATE POLICY post_site_insert ON post FOR INSERT
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY post_site_update ON post FOR UPDATE
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY post_site_delete ON post FOR DELETE
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );

DROP POLICY IF EXISTS post_meta_network_access ON post_meta;
CREATE POLICY post_meta_site_access ON post_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );

DROP POLICY IF EXISTS page_block_network_access ON page_block;
CREATE POLICY page_block_site_read ON page_block FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND (
                app_site_matches(site_id)
                OR EXISTS (
                    SELECT 1
                    FROM post distributed_post
                    JOIN post_distribution distribution
                      ON distribution.network_id = distributed_post.network_id
                     AND distribution.site_id = distributed_post.site_id
                     AND distribution.post_id = distributed_post.id
                    WHERE distributed_post.network_id = page_block.network_id
                      AND distributed_post.site_id = page_block.site_id
                      AND distributed_post.id = page_block.post_id
                      AND distributed_post.status = 'published'
                      AND distributed_post.visibility = 'public'
                      AND distributed_post.published_at <= NOW()
                      AND distribution.target_site_id::TEXT = current_setting('app.site_id', TRUE)
                )
            )
        )
    )
;
CREATE POLICY page_block_site_insert ON page_block FOR INSERT
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY page_block_site_update ON page_block FOR UPDATE
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY page_block_site_delete ON page_block FOR DELETE
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );

DROP POLICY IF EXISTS post_distribution_network_access ON post_distribution;
CREATE POLICY post_distribution_site_access ON post_distribution FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND (app_site_matches(site_id) OR app_site_matches(target_site_id))
        )
    );
CREATE POLICY post_distribution_write ON post_distribution FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );

DROP POLICY IF EXISTS site_meta_network_access ON site_meta;
CREATE POLICY site_meta_site_access ON site_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );

DROP POLICY IF EXISTS setting_access ON setting;
CREATE POLICY setting_access ON setting FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_network_matches(network_id)
            AND (
                (site_id IS NULL AND app_is_network_admin())
                OR (site_id IS NOT NULL AND app_site_matches(site_id) AND (app_is_network_admin() OR app_is_site_admin()))
            )
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_network_matches(network_id)
            AND (
                (site_id IS NULL AND app_is_network_admin())
                OR (site_id IS NOT NULL AND app_site_matches(site_id) AND (app_is_network_admin() OR app_is_site_admin()))
            )
        )
    );

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00004_backend_hardening is an irreversible security cutover';
END $$;
