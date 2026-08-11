-- Deterministic development data for the twenty-eight-table core schema.
BEGIN;
SELECT set_config('app.is_platform_admin', 'true', true);

INSERT INTO networks (id, name, status) VALUES
(1, 'TECN Alumni Association', 'active'),
(2, 'Association of Textile Engineers, Bangladesh', 'active'),
(3, 'AlumniCommons', 'active')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (networks.name, networks.status)
    IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.status);

INSERT INTO sites
    (id, network_id, name, url, is_primary, status)
VALUES
(11, 1, 'TECNAA Member Area', 'https://myn.tecnaa.org', TRUE, 'active'),
(12, 1, 'TECNAA Public Site', 'https://new.tecnaa.org', FALSE, 'active'),
(21, 2, 'ATEB Member Area', 'https://myn.atebd.com', TRUE, 'active'),
(22, 2, 'ATEB Public Site', 'https://new.atebd.com', FALSE, 'active'),
(31, 3, 'AlumniCommons Platform', 'https://new.alumnicommons.com', TRUE, 'active')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    name = EXCLUDED.name,
    url = EXCLUDED.url,
    is_primary = EXCLUDED.is_primary,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (sites.network_id, sites.name, sites.url, sites.is_primary, sites.status)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.name, EXCLUDED.url, EXCLUDED.is_primary, EXCLUDED.status);

INSERT INTO site_meta
    (network_id, site_id, meta_key, value_kind, value_text)
VALUES
(1, 11, 'url_alias.local', 'text', 'http://site-11.alumnicommons.localhost'),
(1, 12, 'url_alias.local', 'text', 'http://site-12.alumnicommons.localhost'),
(2, 21, 'url_alias.local', 'text', 'http://site-21.alumnicommons.localhost'),
(2, 22, 'url_alias.local', 'text', 'http://site-22.alumnicommons.localhost'),
(3, 31, 'url_alias.local', 'text', 'http://localhost')
ON CONFLICT (site_id, meta_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_text = EXCLUDED.value_text,
    updated_at = NOW()
WHERE (site_meta.value_kind, site_meta.value_text)
    IS DISTINCT FROM (EXCLUDED.value_kind, EXCLUDED.value_text);

INSERT INTO users
    (id, email, display_name, status, is_platform_admin, email_verified_at)
VALUES
(101, 'skriaz@live.com', 'Platform Admin', 'active', TRUE, TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(111, 'admin@tecnaa.org', 'TECNAA Admin', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(112, 'member@tecnaa.org', 'TECNAA Member', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(121, 'admin@atebd.com', 'ATEB Admin', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(122, 'member@atebd.com', 'ATEB Member', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    status = EXCLUDED.status,
    is_platform_admin = EXCLUDED.is_platform_admin,
    email_verified_at = EXCLUDED.email_verified_at,
    updated_at = NOW()
WHERE (users.email, users.display_name, users.status, users.is_platform_admin, users.email_verified_at)
    IS DISTINCT FROM (EXCLUDED.email, EXCLUDED.display_name, EXCLUDED.status, EXCLUDED.is_platform_admin, EXCLUDED.email_verified_at);

INSERT INTO user_data
    (id, network_id, user_id, record_type, member_slug, role, status, joined_at)
VALUES
(1, 1, 111, 'membership', 'tecnaa-admin', 'administrator', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(2, 1, 112, 'membership', 'tecnaa-member', 'member', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(3, 2, 121, 'membership', 'ateb-admin', 'administrator', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(4, 2, 122, 'membership', 'ateb-member', 'member', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    user_id = EXCLUDED.user_id,
    record_type = EXCLUDED.record_type,
    member_slug = EXCLUDED.member_slug,
    role = EXCLUDED.role,
    status = EXCLUDED.status,
    joined_at = EXCLUDED.joined_at,
    updated_at = NOW()
WHERE (user_data.network_id, user_data.user_id, user_data.record_type, user_data.member_slug, user_data.role, user_data.status, user_data.joined_at)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.user_id, EXCLUDED.record_type, EXCLUDED.member_slug, EXCLUDED.role, EXCLUDED.status, EXCLUDED.joined_at);

INSERT INTO post
    (id, network_id, site_id, post_type, title, slug, body_markdown, status, published_at)
VALUES
(301, 1, 12, 'article', 'Welcome to the new TECNAA website', 'welcome-new-tecnaa-website', 'The TECN Alumni Association has moved to its new AlumniCommons-powered home.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(302, 2, 22, 'article', 'Welcome to the new ATEB website', 'welcome-new-ateb-website', 'The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(303, 1, 11, 'event', 'TECNAA Member Community Launch', 'tecnaa-member-community-launch', 'The member area is now live for all TECNAA members.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(311, 1, 12, 'page', 'TECNAA Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(321, 2, 22, 'page', 'ATEB Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(331, 3, 31, 'page', 'AlumniCommons Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    post_type = EXCLUDED.post_type,
    title = EXCLUDED.title,
    slug = EXCLUDED.slug,
    body_markdown = EXCLUDED.body_markdown,
    status = EXCLUDED.status,
    published_at = EXCLUDED.published_at,
    updated_at = NOW()
WHERE (post.network_id, post.site_id, post.post_type, post.title, post.slug, post.body_markdown, post.status, post.published_at)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.site_id, EXCLUDED.post_type, EXCLUDED.title, EXCLUDED.slug, EXCLUDED.body_markdown, EXCLUDED.status, EXCLUDED.published_at);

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
    updated_at = NOW()
WHERE (page_block.network_id, page_block.site_id, page_block.post_id, page_block.block_type, page_block.sort_order, page_block.content_json)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.site_id, EXCLUDED.post_id, EXCLUDED.block_type, EXCLUDED.sort_order, EXCLUDED.content_json);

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
    updated_at = NOW()
WHERE (term.network_id, term.taxonomy, term.name, term.slug, term.sort_order)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.taxonomy, EXCLUDED.name, EXCLUDED.slug, EXCLUDED.sort_order);

INSERT INTO term_relationship (network_id, term_id, post_id, sort_order) VALUES
(1, 1, 301, 1),
(1, 2, 303, 1),
(2, 3, 302, 1)
ON CONFLICT (term_id, post_id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    sort_order = EXCLUDED.sort_order
WHERE (term_relationship.network_id, term_relationship.sort_order)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.sort_order);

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
    updated_at = NOW()
WHERE (setting.value_kind, setting.value_text, setting.value_integer, setting.value_decimal,
       setting.value_boolean, setting.value_timestamp, setting.value_json)
    IS DISTINCT FROM (EXCLUDED.value_kind, EXCLUDED.value_text, NULL, NULL, NULL, NULL, NULL);

INSERT INTO setting
    (network_id, site_id, setting_key, value_kind, value_boolean)
VALUES
(1, NULL, 'users.directory_enabled', 'boolean', TRUE),
(2, NULL, 'users.directory_enabled', 'boolean', TRUE)
ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_boolean = EXCLUDED.value_boolean,
    value_text = NULL,
    value_integer = NULL,
    value_decimal = NULL,
    value_timestamp = NULL,
    value_json = NULL,
    updated_at = NOW()
WHERE (setting.value_kind, setting.value_text, setting.value_integer, setting.value_decimal,
       setting.value_boolean, setting.value_timestamp, setting.value_json)
    IS DISTINCT FROM (EXCLUDED.value_kind, NULL, NULL, NULL, EXCLUDED.value_boolean, NULL, NULL);

INSERT INTO packages
    (id, package_key, package_type, status)
VALUES
(1, 'english', 'language', 'enabled')
ON CONFLICT (network_id, site_id, package_key) DO UPDATE SET
    package_type = EXCLUDED.package_type,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (packages.package_type, packages.status)
    IS DISTINCT FROM (EXCLUDED.package_type, EXCLUDED.status);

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
            'SELECT setval(pg_get_serial_sequence(%L, %L), COALESCE(MAX(%I), 1), COUNT(*) > 0) FROM %I',
            sequence_row.table_name,
            sequence_row.column_name,
            sequence_row.column_name,
            sequence_row.table_name
        );
    END LOOP;
END $$;

COMMIT;
