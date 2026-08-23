-- Deterministic development data for the thirty-table core schema.
BEGIN;
SELECT set_config('app.is_platform_admin', 'true', true);

INSERT INTO networks (id, name, phone, status) VALUES
(1, 'TECN Alumni Association', '+8801700000111', 'active'),
(2, 'Association of Textile Engineers, Bangladesh', '+8801700000121', 'active'),
(3, 'AlumniCommons', '+8801700000101', 'active')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    phone = EXCLUDED.phone,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (networks.name, networks.phone, networks.status)
    IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.phone, EXCLUDED.status);

INSERT INTO sites
    (id, network_id, name, url, is_primary, surface, access_mode, status)
VALUES
(11, 1, 'TECNAA Member Area', 'https://myn.tecnaa.org', TRUE, 'member', 'private', 'active'),
(12, 1, 'TECNAA Public Site', 'https://new.tecnaa.org', FALSE, 'website', 'public', 'active'),
(21, 2, 'ATEB Member Area', 'https://myn.atebd.com', TRUE, 'member', 'private', 'active'),
(22, 2, 'ATEB Public Site', 'https://new.atebd.com', FALSE, 'website', 'public', 'active'),
(31, 3, 'AlumniCommons Platform', 'https://new.alumnicommons.com', TRUE, 'member', 'public', 'active')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    name = EXCLUDED.name,
    url = EXCLUDED.url,
    is_primary = EXCLUDED.is_primary,
    surface = EXCLUDED.surface,
    access_mode = EXCLUDED.access_mode,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (sites.network_id, sites.name, sites.url, sites.is_primary, sites.surface, sites.access_mode, sites.status)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.name, EXCLUDED.url, EXCLUDED.is_primary, EXCLUDED.surface, EXCLUDED.access_mode, EXCLUDED.status);

INSERT INTO site_meta
    (network_id, site_id, meta_key, value_kind, value_text)
VALUES
(1, 11, 'url_alias.local', 'text', 'http://my.tecnaa.localhost:3000'),
(1, 12, 'url_alias.local', 'text', 'http://www.tecnaa.localhost:3000'),
(2, 21, 'url_alias.local', 'text', 'http://my.ateb.localhost:3000'),
(2, 22, 'url_alias.local', 'text', 'http://www.ateb.localhost:3000'),
(3, 31, 'url_alias.local', 'text', 'http://alumnicommons.localhost:3000'),
(3, 31, 'url_alias.loopback', 'text', 'http://localhost:3000')
ON CONFLICT (site_id, meta_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_text = EXCLUDED.value_text,
    updated_at = NOW()
WHERE (site_meta.value_kind, site_meta.value_text)
    IS DISTINCT FROM (EXCLUDED.value_kind, EXCLUDED.value_text);

DELETE FROM site_meta
WHERE meta_key IN ('url_alias.local', 'url_alias.loopback')
  AND (site_id, meta_key) NOT IN (
    (11, 'url_alias.local'),
    (12, 'url_alias.local'),
    (21, 'url_alias.local'),
    (22, 'url_alias.local'),
    (31, 'url_alias.local'),
    (31, 'url_alias.loopback')
  );

INSERT INTO setting
    (network_id, site_id, setting_key, value_kind, value_text)
VALUES
(1, 11, 'administration_email', 'text', 'info@tecnaa.org'),
(1, 11, 'phone', 'text', '+8801700000111'),
(1, 12, 'administration_email', 'text', 'info@tecnaa.org'),
(1, 12, 'phone', 'text', '+8801700000111'),
(2, 21, 'administration_email', 'text', 'info@atebd.com'),
(2, 21, 'phone', 'text', '+8801700000121'),
(2, 22, 'administration_email', 'text', 'info@atebd.com'),
(2, 22, 'phone', 'text', '+8801700000121'),
(3, 31, 'administration_email', 'text', 'info@alumnicommons.com'),
(3, 31, 'phone', 'text', '+8801700000101')
ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET
    value_kind = EXCLUDED.value_kind,
    value_text = EXCLUDED.value_text,
    value_integer = NULL,
    value_decimal = NULL,
    value_boolean = NULL,
    value_timestamp = NULL,
    value_json = NULL,
    updated_at = NOW()
WHERE (setting.value_kind, setting.value_text)
    IS DISTINCT FROM (EXCLUDED.value_kind, EXCLUDED.value_text);

-- The Platform Admin development fixture uses 123; other fixtures use Welcome123!.
-- Production credentials are provisioned separately.
INSERT INTO users
    (id, email, phone, password_hash, display_name, status, is_platform_admin, email_verified_at, phone_verified_at)
VALUES
(101, 'skriaz@live.com', '+8801700000101', 'scrypt$16384$8$1$ZWVlZWVlZWVlZWVlZWVlZQ$aOMpjPiMWPGVHTbfjN7FR0XO9Tt6HlQ_FOSS06IdhcQ', 'Platform Admin', 'active', TRUE, TIMESTAMPTZ '2026-01-01 00:00:00+00', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(111, 'info@tecnaa.org', '+8801700000111', 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAbw$S3E9a6wMWXRWi6j_-oRshdX41mO45ntp0BtnGl5RCpI', 'TECNAA Admin', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(112, 'member@tecnaa.org', '+8801700000112', 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAcA$Whqu-Nsm8ym_WbX7blg95o_hCFbdg25zS-p4Kpq_8gI', 'TECNAA Member', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(121, 'info@atebd.com', '+8801700000121', 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAeQ$EcYX3JsOoc2vCAjVLmArQ4vdOnU-tcPrzOetKB-y7KY', 'ATEB Admin', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(122, 'member@atebd.com', '+8801700000122', 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAeg$PHNMjcptcfkMls893TN1z_qo68J5cE8UEdTELWCupTc', 'ATEB Member', 'active', FALSE, TIMESTAMPTZ '2026-01-01 00:00:00+00', TIMESTAMPTZ '2026-01-01 00:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    password_hash = EXCLUDED.password_hash,
    display_name = EXCLUDED.display_name,
    status = EXCLUDED.status,
    is_platform_admin = EXCLUDED.is_platform_admin,
    email_verified_at = EXCLUDED.email_verified_at,
    phone_verified_at = EXCLUDED.phone_verified_at,
    updated_at = NOW()
WHERE (users.email, users.phone, users.password_hash, users.display_name, users.status, users.is_platform_admin, users.email_verified_at, users.phone_verified_at)
    IS DISTINCT FROM (EXCLUDED.email, EXCLUDED.phone, EXCLUDED.password_hash, EXCLUDED.display_name, EXCLUDED.status, EXCLUDED.is_platform_admin, EXCLUDED.email_verified_at, EXCLUDED.phone_verified_at);

INSERT INTO user_data
    (id, network_id, user_id, record_type, member_slug, role, status, joined_at)
VALUES
(1, 1, 111, 'membership', 'tecnaa-admin', 'administrator', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(2, 1, 112, 'membership', 'tecnaa-member', 'member', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(3, 2, 121, 'membership', 'ateb-admin', 'administrator', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(4, 2, 122, 'membership', 'ateb-member', 'member', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(5, 3, 101, 'membership', 'skriaz', 'member', 'active', TIMESTAMPTZ '2026-01-01 00:00:00+00')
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

INSERT INTO channels
    (id, network_id, site_id, channel_key, channel_type, driver_key, name, status, priority)
VALUES
(401, 1, NULL, 'in_app', 'in_app', 'core.in_app', 'In-app notifications', 'enabled', 10),
(402, 2, NULL, 'in_app', 'in_app', 'core.in_app', 'In-app notifications', 'enabled', 10),
(403, 3, NULL, 'in_app', 'in_app', 'core.in_app', 'In-app notifications', 'enabled', 10)
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    channel_key = EXCLUDED.channel_key,
    channel_type = EXCLUDED.channel_type,
    driver_key = EXCLUDED.driver_key,
    name = EXCLUDED.name,
    status = EXCLUDED.status,
    priority = EXCLUDED.priority,
    updated_at = NOW();

INSERT INTO notifications
    (id, network_id, site_id, channel_id, recipient_user_id, notification_type,
     title, body, action_url, status, read_at, delivery_status, sent_at, delivered_at,
     created_at, updated_at)
VALUES
(501, 1, NULL, 401, 112, 'core.welcome', 'Welcome to TECNAA',
 'Your member space is ready. Start by seeing what the community is sharing.', '/content',
 'unread', NULL, 'delivered', TIMESTAMPTZ '2026-08-20 09:00:00+00', TIMESTAMPTZ '2026-08-20 09:00:00+00',
 TIMESTAMPTZ '2026-08-20 09:00:00+00', TIMESTAMPTZ '2026-08-20 09:00:00+00'),
(502, 1, NULL, 401, 112, 'core.directory.ready', 'Find fellow members',
 'The member directory is available when you want to reconnect.', '/directory',
 'read', TIMESTAMPTZ '2026-08-19 10:00:00+00', 'delivered', TIMESTAMPTZ '2026-08-19 10:00:00+00', TIMESTAMPTZ '2026-08-19 10:00:00+00',
 TIMESTAMPTZ '2026-08-19 10:00:00+00', TIMESTAMPTZ '2026-08-19 10:00:00+00'),
(503, 2, NULL, 402, 122, 'core.welcome', 'Welcome to ATEB',
 'Your member space is ready. Start by seeing what the community is sharing.', '/content',
 'unread', NULL, 'delivered', TIMESTAMPTZ '2026-08-20 09:30:00+00', TIMESTAMPTZ '2026-08-20 09:30:00+00',
 TIMESTAMPTZ '2026-08-20 09:30:00+00', TIMESTAMPTZ '2026-08-20 09:30:00+00'),
(504, 2, NULL, 402, 122, 'core.directory.ready', 'Your member directory',
 'Browse the directory to find people across your alumni network.', '/directory',
 'unread', NULL, 'delivered', TIMESTAMPTZ '2026-08-19 10:30:00+00', TIMESTAMPTZ '2026-08-19 10:30:00+00',
 TIMESTAMPTZ '2026-08-19 10:30:00+00', TIMESTAMPTZ '2026-08-19 10:30:00+00'),
(505, 3, NULL, 403, 101, 'core.welcome', 'Welcome to AlumniCommons',
 'Your notification center is ready. Important updates will stay easy to find.', '/content',
 'unread', NULL, 'delivered', TIMESTAMPTZ '2026-08-21 08:00:00+00', TIMESTAMPTZ '2026-08-21 08:00:00+00',
 TIMESTAMPTZ '2026-08-21 08:00:00+00', TIMESTAMPTZ '2026-08-21 08:00:00+00'),
(506, 3, NULL, 403, 101, 'core.directory.ready', 'Your member space is ready',
 'Browse member content or return here whenever there is something new.', '/content',
 'read', TIMESTAMPTZ '2026-08-20 08:00:00+00', 'delivered', TIMESTAMPTZ '2026-08-20 08:00:00+00', TIMESTAMPTZ '2026-08-20 08:00:00+00',
 TIMESTAMPTZ '2026-08-20 08:00:00+00', TIMESTAMPTZ '2026-08-20 08:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    channel_id = EXCLUDED.channel_id,
    recipient_user_id = EXCLUDED.recipient_user_id,
    notification_type = EXCLUDED.notification_type,
    title = EXCLUDED.title,
    body = EXCLUDED.body,
    action_url = EXCLUDED.action_url,
    delivery_status = EXCLUDED.delivery_status,
    sent_at = EXCLUDED.sent_at,
    delivered_at = EXCLUDED.delivered_at,
    failed_at = NULL,
    created_at = EXCLUDED.created_at
WHERE (notifications.network_id, notifications.site_id, notifications.channel_id,
       notifications.recipient_user_id, notifications.notification_type, notifications.title,
       notifications.body, notifications.action_url, notifications.delivery_status,
       notifications.sent_at, notifications.delivered_at, notifications.failed_at,
       notifications.created_at)
    IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.site_id, EXCLUDED.channel_id,
       EXCLUDED.recipient_user_id, EXCLUDED.notification_type, EXCLUDED.title,
       EXCLUDED.body, EXCLUDED.action_url, EXCLUDED.delivery_status,
       EXCLUDED.sent_at, EXCLUDED.delivered_at, NULL, EXCLUDED.created_at);

INSERT INTO post
	(id, network_id, site_id, post_type, locale, title, slug, body_markdown, status, published_at)
VALUES
(301, 1, 12, 'post', 'en', 'Welcome to the new TECNAA website', 'welcome-new-tecnaa-website', 'The TECN Alumni Association has moved to its new AlumniCommons-powered home.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(302, 2, 22, 'post', 'en', 'Welcome to the new ATEB website', 'welcome-new-ateb-website', 'The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(303, 1, 11, 'post', 'en', 'TECNAA Member Community Launch', 'tecnaa-member-community-launch', 'The member area is now live for all TECNAA members.', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(311, 1, 12, 'page', 'en', 'TECNAA Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(321, 2, 22, 'page', 'en', 'ATEB Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00'),
(331, 3, 31, 'page', 'en', 'AlumniCommons Home', 'home', '', 'published', TIMESTAMPTZ '2026-01-01 00:00:00+00')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    post_type = EXCLUDED.post_type,
	locale = EXCLUDED.locale,
    title = EXCLUDED.title,
    slug = EXCLUDED.slug,
    body_markdown = EXCLUDED.body_markdown,
    status = EXCLUDED.status,
    published_at = EXCLUDED.published_at,
    updated_at = NOW()
WHERE (post.network_id, post.site_id, post.post_type, post.locale, post.title, post.slug, post.body_markdown, post.status, post.published_at)
	IS DISTINCT FROM (EXCLUDED.network_id, EXCLUDED.site_id, EXCLUDED.post_type, EXCLUDED.locale, EXCLUDED.title, EXCLUDED.slug, EXCLUDED.body_markdown, EXCLUDED.status, EXCLUDED.published_at);

INSERT INTO page_block
    (id, network_id, site_id, post_id, client_id, block_type, sort_order, content_json)
VALUES
(1, 1, 12, 311, 'hero', 'core.heading', 1, '{"text":"TECNAA"}'),
(2, 1, 12, 311, 'grid', 'core.query', 2, '{}'),
(3, 2, 22, 321, 'hero', 'core.heading', 1, '{"text":"ATEB"}'),
(4, 2, 22, 321, 'grid', 'core.query', 2, '{}'),
(5, 3, 31, 331, 'hero', 'core.heading', 1, '{"text":"AlumniCommons"}')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    post_id = EXCLUDED.post_id,
    block_type = EXCLUDED.block_type,
    client_id = EXCLUDED.client_id,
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
(1, 'english', 'language', 'enabled'),
(2, 'bangla', 'language', 'enabled'),
(3, 'alumnicommons', 'theme', 'enabled')
ON CONFLICT (network_id, site_id, package_key) DO UPDATE SET
    package_type = EXCLUDED.package_type,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (packages.package_type, packages.status)
    IS DISTINCT FROM (EXCLUDED.package_type, EXCLUDED.status);

-- The Forms module is enabled at Network scope in the development fixture so
-- every seeded Site can exercise the complete authoring and submission flow.
INSERT INTO packages
    (id, network_id, site_id, package_key, package_type, status)
VALUES
(4, 1, NULL, 'forms', 'module', 'enabled'),
(5, 2, NULL, 'forms', 'module', 'enabled'),
(6, 3, NULL, 'forms', 'module', 'enabled')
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
