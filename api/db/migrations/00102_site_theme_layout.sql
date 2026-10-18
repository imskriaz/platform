-- +migrate Up
-- Presentation overrides reference immutable validated Theme templates.
ALTER TABLE site_widget_placement DROP CONSTRAINT site_widget_placement_sidebar_id_check;
ALTER TABLE site_widget_placement ADD CONSTRAINT site_widget_placement_sidebar_id_check
    CHECK (sidebar_id ~ '^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$');
CREATE TABLE site_theme_layout (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    version SMALLINT NOT NULL DEFAULT 1 CHECK (version = 1),
    theme_key VARCHAR(64) NOT NULL CHECK (theme_key ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
    theme_version VARCHAR(50) NOT NULL CHECK (theme_version ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.-]+)?$'),
    PRIMARY KEY (network_id, site_id),
    FOREIGN KEY (network_id, site_id) REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE site_theme_layout_part (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    slot VARCHAR(10) NOT NULL CHECK (slot IN ('header', 'footer', 'navigation')),
    template_key VARCHAR(64) NOT NULL CHECK (template_key ~ '^(header|footer|navigation)\.[a-z][a-z0-9-]{0,47}$'
        AND split_part(template_key, '.', 1) = slot),
    PRIMARY KEY (network_id, site_id, slot),
    FOREIGN KEY (network_id, site_id) REFERENCES site_theme_layout(network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE site_theme_layout_responsive (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    viewport VARCHAR(7) NOT NULL CHECK (viewport IN ('mobile', 'tablet', 'desktop')),
    page_gutter SMALLINT CHECK (page_gutter BETWEEN 12 AND 64),
    header_height SMALLINT CHECK (header_height BETWEEN 40 AND 120),
    content_width SMALLINT CHECK (content_width BETWEEN 640 AND 1600),
    navigation_width SMALLINT CHECK (navigation_width BETWEEN 180 AND 420),
    PRIMARY KEY (network_id, site_id, viewport),
    FOREIGN KEY (network_id, site_id) REFERENCES site_theme_layout(network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE site_theme_layout ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_theme_layout FORCE ROW LEVEL SECURITY;
ALTER TABLE site_theme_layout_part ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_theme_layout_part FORCE ROW LEVEL SECURITY;
ALTER TABLE site_theme_layout_responsive ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_theme_layout_responsive FORCE ROW LEVEL SECURITY;
CREATE POLICY site_theme_layout_scope ON site_theme_layout FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
CREATE POLICY site_theme_layout_part_scope ON site_theme_layout_part FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
CREATE POLICY site_theme_layout_responsive_scope ON site_theme_layout_responsive FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
GRANT SELECT, INSERT, UPDATE, DELETE ON site_theme_layout, site_theme_layout_part, site_theme_layout_responsive TO app_runtime;
CREATE TRIGGER site_theme_layout_live AFTER INSERT OR UPDATE OR DELETE ON site_theme_layout FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_theme_layout_part_live AFTER INSERT OR UPDATE OR DELETE ON site_theme_layout_part FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_theme_layout_responsive_live AFTER INSERT OR UPDATE OR DELETE ON site_theme_layout_responsive FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');

-- +migrate Down
-- Do not discard placements that require the corrected area contract.
ALTER TABLE site_widget_placement DROP CONSTRAINT site_widget_placement_sidebar_id_check;
ALTER TABLE site_widget_placement ADD CONSTRAINT site_widget_placement_sidebar_id_check
    CHECK (sidebar_id ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$');
DROP TABLE site_theme_layout_responsive;
DROP TABLE site_theme_layout_part;
DROP TABLE site_theme_layout;
