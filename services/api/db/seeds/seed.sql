-- Deterministic development data for the twenty-eight-table core schema.
SELECT set_config('app.is_platform_admin', 'true', false);

INSERT INTO networks (id, name, status) VALUES
(1, 'TECN Alumni Association', 'active'),
(2, 'Association of Textile Engineers, Bangladesh', 'active'),
(3, 'AlumniCommons', 'active')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    status = EXCLUDED.status,
    updated_at = NOW();

INSERT INTO sites
    (id, network_id, name, hostname, path_prefix, is_primary, status)
VALUES
(11, 1, 'TECNAA Member Area', 'myn.tecnaa.org', '/', TRUE, 'active'),
(12, 1, 'TECNAA Public Site', 'new.tecnaa.org', '/', FALSE, 'active'),
(21, 2, 'ATEB Member Area', 'myn.atebd.com', '/', TRUE, 'active'),
(22, 2, 'ATEB Public Site', 'new.atebd.com', '/', FALSE, 'active'),
(31, 3, 'AlumniCommons Platform', 'new.alumnicommons.com', '/', TRUE, 'active')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    name = EXCLUDED.name,
    hostname = EXCLUDED.hostname,
    path_prefix = EXCLUDED.path_prefix,
    is_primary = EXCLUDED.is_primary,
    status = EXCLUDED.status,
    updated_at = NOW();

INSERT INTO site_meta
    (network_id, site_id, meta_key, value_kind, value_text)
VALUES
(1, 11, 'hostname_alias.local', 'text', 'site-11.alumnicommons.localhost'),
(1, 12, 'hostname_alias.local', 'text', 'site-12.alumnicommons.localhost'),
(2, 21, 'hostname_alias.local', 'text', 'site-21.alumnicommons.localhost'),
(2, 22, 'hostname_alias.local', 'text', 'site-22.alumnicommons.localhost'),
(3, 31, 'hostname_alias.local', 'text', 'localhost')
ON CONFLICT (site_id, meta_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_text = EXCLUDED.value_text,
    updated_at = NOW();

INSERT INTO users
    (id, email, display_name, status, is_platform_admin, email_verified_at)
VALUES
(101, 'skriaz@live.com', 'Platform Admin', 'active', TRUE, NOW()),
(111, 'admin@tecnaa.org', 'TECNAA Admin', 'active', FALSE, NOW()),
(112, 'member@tecnaa.org', 'TECNAA Member', 'active', FALSE, NOW()),
(121, 'admin@atebd.com', 'ATEB Admin', 'active', FALSE, NOW()),
(122, 'member@atebd.com', 'ATEB Member', 'active', FALSE, NOW())
ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    status = EXCLUDED.status,
    is_platform_admin = EXCLUDED.is_platform_admin,
    email_verified_at = EXCLUDED.email_verified_at,
    updated_at = NOW();

INSERT INTO user_data
    (id, network_id, user_id, record_type, member_slug, role, status, joined_at)
VALUES
(1, 1, 111, 'membership', 'tecnaa-admin', 'administrator', 'active', NOW()),
(2, 1, 112, 'membership', 'tecnaa-member', 'member', 'active', NOW()),
(3, 2, 121, 'membership', 'ateb-admin', 'administrator', 'active', NOW()),
(4, 2, 122, 'membership', 'ateb-member', 'member', 'active', NOW())
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    user_id = EXCLUDED.user_id,
    record_type = EXCLUDED.record_type,
    member_slug = EXCLUDED.member_slug,
    role = EXCLUDED.role,
    status = EXCLUDED.status,
    joined_at = EXCLUDED.joined_at,
    updated_at = NOW();

INSERT INTO post
    (id, network_id, site_id, post_type, title, slug, body_markdown, status, published_at)
VALUES
(301, 1, 12, 'article', 'Welcome to the new TECNAA website', 'welcome-new-tecnaa-website', 'The TECN Alumni Association has moved to its new AlumniCommons-powered home.', 'published', NOW()),
(302, 2, 22, 'article', 'Welcome to the new ATEB website', 'welcome-new-ateb-website', 'The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.', 'published', NOW()),
(303, 1, 11, 'event', 'TECNAA Member Community Launch', 'tecnaa-member-community-launch', 'The member area is now live for all TECNAA members.', 'published', NOW()),
(311, 1, 12, 'page', 'TECNAA Home', 'home', '', 'published', NOW()),
(321, 2, 22, 'page', 'ATEB Home', 'home', '', 'published', NOW()),
(331, 3, 31, 'page', 'AlumniCommons Home', 'home', '', 'published', NOW())
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    post_type = EXCLUDED.post_type,
    title = EXCLUDED.title,
    slug = EXCLUDED.slug,
    body_markdown = EXCLUDED.body_markdown,
    status = EXCLUDED.status,
    published_at = EXCLUDED.published_at,
    updated_at = NOW();

INSERT INTO page_block
    (id, network_id, site_id, post_id, block_type, sort_order, content_json)
VALUES
(1, 1, 12, 311, 'HeroBanner', 1, '{"heading":"TECNAA"}'),
(2, 1, 12, 311, 'ArticleGrid', 2, '{}'),
(3, 2, 22, 321, 'HeroBanner', 1, '{"heading":"ATEB"}'),
(4, 2, 22, 321, 'ArticleGrid', 2, '{}'),
(5, 3, 31, 331, 'HeroBanner', 1, '{"heading":"AlumniCommons"}')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    post_id = EXCLUDED.post_id,
    block_type = EXCLUDED.block_type,
    sort_order = EXCLUDED.sort_order,
    content_json = EXCLUDED.content_json,
    updated_at = NOW();

INSERT INTO term (id, network_id, taxonomy, name, slug, sort_order) VALUES
(1, 1, 'category', 'News', 'news', 1),
(2, 1, 'category', 'Events', 'events', 2),
(3, 2, 'category', 'News', 'news', 1)
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    taxonomy = EXCLUDED.taxonomy,
    name = EXCLUDED.name,
    slug = EXCLUDED.slug,
    sort_order = EXCLUDED.sort_order,
    updated_at = NOW();

INSERT INTO term_relationship (network_id, term_id, post_id, sort_order) VALUES
(1, 1, 301, 1),
(1, 2, 303, 1),
(2, 3, 302, 1)
ON CONFLICT (term_id, post_id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    sort_order = EXCLUDED.sort_order;

INSERT INTO setting
    (network_id, site_id, setting_key, value_kind, value_text)
VALUES
(NULL, NULL, 'platform_url', 'text', 'https://new.alumnicommons.com')
ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_text = EXCLUDED.value_text,
    value_integer = NULL,
    value_decimal = NULL,
    value_boolean = NULL,
    value_timestamp = NULL,
    value_json = NULL,
    updated_at = NOW();

INSERT INTO setting
    (network_id, site_id, setting_key, value_kind, value_boolean)
VALUES
(1, NULL, 'users.directory_enabled', 'boolean', TRUE),
(2, NULL, 'users.directory_enabled', 'boolean', TRUE)
ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_boolean = EXCLUDED.value_boolean,
    updated_at = NOW();

INSERT INTO packages
    (id, package_key, package_type, status)
VALUES
(1, 'english', 'language', 'enabled')
ON CONFLICT (network_id, site_id, package_key) DO UPDATE SET
    package_type = EXCLUDED.package_type,
    status = EXCLUDED.status,
    updated_at = NOW();

DO $$
DECLARE
    sequence_row RECORD;
BEGIN
    FOR sequence_row IN
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (is_identity = 'YES' OR column_default LIKE 'nextval%')
    LOOP
        EXECUTE format(
            'SELECT setval(pg_get_serial_sequence(%L, %L), COALESCE((SELECT MAX(%I) FROM %I), 1))',
            sequence_row.table_name,
            sequence_row.column_name,
            sequence_row.column_name,
            sequence_row.table_name
        );
    END LOOP;
END $$;
