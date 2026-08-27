-- +migrate Up
-- Site presentation choices are relational because placement, ordering, and
-- visibility are queried independently by the public renderer and Customiser.

CREATE TABLE site_presentation (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    homepage_mode VARCHAR(20) NOT NULL DEFAULT 'latest_posts'
        CHECK (homepage_mode IN ('latest_posts', 'page')),
    homepage_post_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (network_id, site_id),
    CONSTRAINT site_presentation_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_presentation_homepage_fk FOREIGN KEY (homepage_post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT site_presentation_homepage_valid CHECK (
        (homepage_mode = 'latest_posts' AND homepage_post_id IS NULL)
        OR (homepage_mode = 'page' AND homepage_post_id IS NOT NULL)
    )
);

CREATE TABLE site_navigation_placement (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    item_key VARCHAR(160) NOT NULL CHECK (item_key ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$'),
    location_id VARCHAR(100) NOT NULL CHECK (location_id ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$'),
    position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 199),
    visible BOOLEAN NOT NULL,
    PRIMARY KEY (network_id, site_id, item_key),
    CONSTRAINT site_navigation_placement_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_navigation_placement_position_unique UNIQUE (network_id, site_id, location_id, position)
);

CREATE TABLE site_widget_placement (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    widget_key VARCHAR(160) NOT NULL CHECK (widget_key ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$'),
    sidebar_id VARCHAR(100) NOT NULL CHECK (sidebar_id ~ '^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$'),
    position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 99),
    visible BOOLEAN NOT NULL,
    PRIMARY KEY (network_id, site_id, widget_key),
    CONSTRAINT site_widget_placement_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_widget_placement_position_unique UNIQUE (network_id, site_id, sidebar_id, position)
);

CREATE TRIGGER site_presentation_updated_at BEFORE UPDATE ON site_presentation
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

INSERT INTO site_presentation (network_id, site_id)
SELECT network_id, id FROM sites;

-- Preserve the existing member right-rail content when it becomes a managed Widget.
INSERT INTO site_widget_placement (network_id, site_id, widget_key, sidebar_id, position, visible)
SELECT network_id, id, 'core.important', 'member.right', 0, TRUE FROM sites;

ALTER TABLE site_presentation ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_navigation_placement ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_widget_placement ENABLE ROW LEVEL SECURITY;

CREATE POLICY site_presentation_scope ON site_presentation FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
CREATE POLICY site_navigation_placement_scope ON site_navigation_placement FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
CREATE POLICY site_widget_placement_scope ON site_widget_placement FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));

ALTER TABLE site_presentation FORCE ROW LEVEL SECURITY;
ALTER TABLE site_navigation_placement FORCE ROW LEVEL SECURITY;
ALTER TABLE site_widget_placement FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON site_presentation TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON site_navigation_placement TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON site_widget_placement TO app_runtime;

-- +migrate Down
DROP TABLE site_widget_placement;
DROP TABLE site_navigation_placement;
DROP TABLE site_presentation;
