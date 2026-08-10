-- Database Seed Script for AlumniCommons Platform (BIGINT integer-key baseline)
-- Real tenant structure: network 1 = TECNAA (TECN Alumni Association),
-- network 2 = ATEB (Association of Textile Engineers, Bangladesh),
-- network 3 = AlumniCommons (platform operator, landing site only).
-- Sites 11/21 are the network root sites (member areas); 12/22 are the public
-- sites; 31 is the platform landing. Deterministic entity ids: networks 1-3,
-- sites 11-31, accounts 1xx, spaces 2xx, posts 3xx.

-- Seed execution is an explicit Platform operation. Phase 1 RLS policies are
-- forced even for the table owner, so the trusted context must be present.
SELECT set_config('app.is_platform_admin', 'true', false);

-- 1. Universal entities
INSERT INTO entity (id, network_id, kind, status) VALUES
-- Networks
(1, NULL, 'network', 'active'),
(2, NULL, 'network', 'active'),
(3, NULL, 'network', 'active'),
-- Sites
(11, 1, 'site', 'active'),
(12, 1, 'site', 'active'),
(21, 2, 'site', 'active'),
(22, 2, 'site', 'active'),
(31, 3, 'site', 'active'),
-- Global accounts (Network membership is represented separately)
(101, NULL, 'account', 'active'),
(111, NULL, 'account', 'active'),
(112, NULL, 'account', 'active'),
(121, NULL, 'account', 'active'),
(122, NULL, 'account', 'active'),
-- Spaces
(201, 1, 'space', 'active'),
(202, 1, 'space', 'active'),
(203, 2, 'space', 'active'),
(204, 2, 'space', 'active'),
-- Posts
(301, 1, 'post', 'active'),
(302, 2, 'post', 'active'),
(303, 1, 'post', 'active')
ON CONFLICT (id) DO NOTHING;

-- 2. Tenant Networks & Sites
INSERT INTO network (entity_id, name, slug, status) VALUES
(1, 'TECN Alumni Association', 'tecnaa', 'active'),
(2, 'Association of Textile Engineers, Bangladesh', 'ateb', 'active'),
(3, 'AlumniCommons', 'alumnicommons', 'active')
ON CONFLICT (entity_id) DO UPDATE SET
    name = EXCLUDED.name,
    slug = EXCLUDED.slug,
    status = EXCLUDED.status,
    updated_at = NOW();

INSERT INTO site (entity_id, network_id, name, slug, status) VALUES
(11, 1, 'TECNAA Member Area', 'main', 'active'),
(12, 1, 'TECNAA Public Site', 'public', 'active'),
(21, 2, 'ATEB Member Area', 'main', 'active'),
(22, 2, 'ATEB Public Site', 'public', 'active'),
(31, 3, 'AlumniCommons Platform', 'landing', 'active')
ON CONFLICT (entity_id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    name = EXCLUDED.name,
    slug = EXCLUDED.slug,
    status = EXCLUDED.status,
    updated_at = NOW();

-- Product surface is a Network-owned Site role, never a hostname convention.
UPDATE network
SET primary_site_id = CASE entity_id
    WHEN 1 THEN 11
    WHEN 2 THEN 21
    ELSE NULL
END,
updated_at = NOW()
WHERE entity_id IN (1, 2, 3);

-- 3. Type Definitions
INSERT INTO type_def (id, network_id, target_kind, type_key, name) VALUES
(1, 1, 'post', 'article', 'News Article'),
(2, 1, 'post', 'event', 'Association Event'),
(3, 1, 'post', 'job', 'Job Listing'),
(4, 2, 'post', 'article', 'News Article'),
(5, 2, 'post', 'event', 'Association Event'),
(6, 2, 'post', 'job', 'Job Listing')
ON CONFLICT (id) DO NOTHING;

-- 4. Global accounts. Membership below supplies the Network boundary.
INSERT INTO account (entity_id, email, phone, display_name, username, status) VALUES
(101, 'skriaz@live.com', NULL, 'Platform Admin', 'platform-admin', 'active'),
(111, 'admin@tecnaa.org', NULL, 'TECNAA Admin', 'tecnaa-admin', 'active'),
(112, 'member@tecnaa.org', NULL, 'TECNAA Member', 'tecnaa-member', 'active'),
(121, 'admin@atebd.com', NULL, 'ATEB Admin', 'ateb-admin', 'active'),
(122, 'member@atebd.com', NULL, 'ATEB Member', 'ateb-member', 'active')
ON CONFLICT (entity_id) DO UPDATE SET
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    display_name = EXCLUDED.display_name,
    username = EXCLUDED.username,
    status = EXCLUDED.status,
    updated_at = NOW();

-- 4b. Sign-in identities for the seeded accounts (email OTP login).
-- Account 101 has one canonical email identity. Remove the replaced seed
-- address so reseeding an existing environment performs the same clean cutover
-- as a fresh database.
DELETE FROM user_identity
WHERE account_id = 101
  AND identity_type = 'email'
  AND identifier <> 'skriaz@live.com';

INSERT INTO user_identity (account_id, identity_type, identifier, is_verified, verified_at) VALUES
(101, 'email', 'skriaz@live.com', true, NOW()),
(111, 'email', 'admin@tecnaa.org', true, NOW()),
(112, 'email', 'member@tecnaa.org', true, NOW()),
(121, 'email', 'admin@atebd.com', true, NOW()),
(122, 'email', 'member@atebd.com', true, NOW())
ON CONFLICT (identity_type, identifier) DO UPDATE SET
    account_id = EXCLUDED.account_id,
    is_verified = EXCLUDED.is_verified,
    verified_at = EXCLUDED.verified_at;

-- 5. Spaces across tenant partitions
INSERT INTO space (entity_id, network_id, name, slug, space_type, status) VALUES
(201, 1, 'TECN Alumni Association', 'tecn-alumni-association', 'organization', 'active'),
(202, 1, 'TECNAA Chapters', 'tecnaa-chapters', 'group', 'active'),
(203, 2, 'Association of Textile Engineers, Bangladesh', 'ateb-hq', 'organization', 'active'),
(204, 2, 'ATEB Regional Committees', 'ateb-committees', 'group', 'active')
ON CONFLICT (entity_id) DO NOTHING;

-- 6. Dynamic Content Posts across tenant partitions
INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status) VALUES
(301, 1, 12, 1, 'Welcome to the new TECNAA website', 'welcome-new-tecnaa-website', 'The TECN Alumni Association has moved to its new AlumniCommons-powered home.', 'published'),
(302, 2, 22, 4, 'Welcome to the new ATEB website', 'welcome-new-ateb-website', 'The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.', 'published'),
(303, 1, 11, 2, 'TECNAA Member Community Launch', 'tecnaa-member-community-launch', 'The member area is now live for all TECNAA members.', 'published')
ON CONFLICT (entity_id) DO NOTHING;

-- 7. Full-Text Search Projections (subject_entity_id -> post entity ids)
INSERT INTO search_document (network_id, subject_entity_id, entity_kind, title, content_text, tsv_content) VALUES
(1, 301, 'post', 'Welcome to the new TECNAA website', 'The TECN Alumni Association has moved to its new AlumniCommons-powered home.', to_tsvector('english', 'Welcome to the new TECNAA website The TECN Alumni Association has moved to its new AlumniCommons-powered home.')),
(2, 302, 'post', 'Welcome to the new ATEB website', 'The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.', to_tsvector('english', 'Welcome to the new ATEB website The Association of Textile Engineers, Bangladesh has moved to its new AlumniCommons-powered home.')),
(1, 303, 'post', 'TECNAA Member Community Launch', 'The member area is now live for all TECNAA members.', to_tsvector('english', 'TECNAA Member Community Launch The member area is now live for all TECNAA members.'))
ON CONFLICT (subject_entity_id) DO NOTHING;

-- 8. Memberships across tenant networks. Every member holds a root membership
-- (space_entity_id NULL); Space memberships are additional rows.
INSERT INTO membership (id, network_id, account_id, space_entity_id, member_slug, status) VALUES
(1, 1, 111, NULL, 'tecnaa-admin', 'active'),
(2, 1, 112, NULL, 'tecnaa-member', 'active'),
(3, 2, 121, NULL, 'ateb-admin', 'active'),
(4, 2, 122, NULL, 'ateb-member', 'active'),
(5, 1, 111, 201, NULL, 'active'),
(6, 2, 121, 203, NULL, 'active')
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    account_id = EXCLUDED.account_id,
    space_entity_id = EXCLUDED.space_entity_id,
    member_slug = EXCLUDED.member_slug,
    status = EXCLUDED.status;

-- 9. Dynamic Schema Definitions and Fields
INSERT INTO schema_def (id, network_id, schema_key, version_no, name, description, context, status, is_system) VALUES
(1, 1, 'article_schema', 1, 'News Article Schema', 'Core dynamic attributes for association news posts.', 'post', 'active', true),
(2, 2, 'article_schema', 1, 'News Article Schema', 'Core dynamic attributes for association news posts.', 'post', 'active', true),
(10, NULL, 'member_profile', 1, 'Protected Member Profile', 'Platform-owned profile fields inherited by every Network.', 'profile', 'active', true),
(11, 1, 'member_profile_extension', 1, 'TECNAA Profile Extension', 'Network presentation and custom-field layer.', 'profile', 'active', false),
(12, 2, 'member_profile_extension', 1, 'ATEB Profile Extension', 'Network presentation and custom-field layer.', 'profile', 'active', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO field_def (id, schema_def_id, field_key, label, field_type, is_required, is_searchable, sort_order) VALUES
(1, 1, 'reading_time_minutes', 'Estimated Reading Time (Min)', 'number', true, true, 1),
(2, 1, 'primary_topic', 'Primary Topic', 'text', true, true, 2),
(3, 2, 'reading_time_minutes', 'Estimated Reading Time (Min)', 'number', true, true, 1),
(4, 2, 'primary_topic', 'Primary Topic', 'text', true, true, 2),
(10, 10, 'display_name', 'Display name', 'text', true, true, 1),
(11, 10, 'about', 'About', 'long_text', false, true, 2),
(12, 11, 'graduation_year', 'Graduation year', 'integer', false, true, 1),
(13, 12, 'graduation_year', 'Graduation year', 'integer', false, true, 1),
(14, 10, 'headline', 'Professional headline', 'text', false, true, 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO profile_section_def
    (id, schema_def_id, section_key, label, sort_order, is_system, allow_network_hide)
VALUES
(1, 10, 'header', 'Profile header', 1, true, false),
(2, 10, 'about', 'About', 2, true, true),
(3, 11, 'alumni', 'Alumni details', 1, false, true),
(4, 12, 'alumni', 'Alumni details', 1, false, true)
ON CONFLICT (id) DO NOTHING;

UPDATE field_def SET profile_section_id = 1 WHERE id = 10;
UPDATE field_def SET profile_section_id = 2 WHERE id = 11;
UPDATE field_def SET profile_section_id = 3 WHERE id = 12;
UPDATE field_def SET profile_section_id = 4 WHERE id = 13;
UPDATE field_def SET profile_section_id = 1 WHERE id = 14;

INSERT INTO profile_schema_binding
    (id, scope_type, network_id, schema_def_id, inherits_binding_id, status, published_at)
VALUES
(1, 'platform', NULL, 10, NULL, 'active', NOW()),
(2, 'network', 1, 11, 1, 'active', NOW()),
(3, 'network', 2, 12, 1, 'active', NOW())
ON CONFLICT (id) DO NOTHING;

-- 10. Capability catalogue and roles. Access levels: guest (anonymous, no
-- stored row), user (any active membership), moderator and administrator
-- (assignable roles). No access token is seeded: local sessions must be
-- created by the authentication service, which stores only a SHA-256 hash in
-- auth_session.access_token_hash.
INSERT INTO permission_catalog
    (permission_key, name, description, platform_allowed, network_allowed, site_allowed)
VALUES
('platform.manage', 'Manage platform', 'Platform configuration and tenant lifecycle.', true, false, false),
('network.manage', 'Manage Networks', 'Network configuration and delegated administration.', true, true, false),
('site.manage', 'Manage Sites', 'Site configuration, domains, appearance, and publishing.', true, true, true),
('profile.platform.manage', 'Manage protected profiles', 'Publish protected Platform profile schemas.', true, false, false),
('profile.network.manage', 'Manage Network profiles', 'Extend and publish a Network profile schema.', true, true, false),
('cms.manage', 'Manage CMS', 'Create, revise, moderate, and publish Site content.', true, true, true),
('cms.moderate', 'Moderate content', 'Review, approve, and remove member content and comments.', true, true, true),
('modules.approve', 'Approve modules', 'Approve signed modules for tenant use.', true, false, false),
('modules.manage', 'Manage modules', 'Enable and configure approved modules.', true, true, true),
('audit.read', 'Read audit log', 'View append-only administrative audit records.', true, true, true),
('members.manage', 'Manage members', 'Invite, moderate, and administer Network members.', true, true, true),
('roles.manage', 'Manage roles', 'Create and assign delegated tenant roles.', true, true, true),
('admin.dashboard.read', 'View admin dashboard', 'View scope-safe administrative summaries.', true, true, true),
('admin.sites.read', 'View Sites', 'List Sites within the authorized scope.', true, true, true),
('cms.content.read', 'View CMS content', 'List Site content and publishing state.', true, true, true),
('cms.content.create', 'Create CMS content', 'Create Site content and its initial revision.', true, true, true),
('cms.content.update', 'Update CMS content', 'Change content state and restore revisions.', true, true, true),
('admin.modules.read', 'View modules', 'View the approved module catalogue and installations.', true, true, true),
('admin.modules.manage', 'Manage module installations', 'Install, enable, and disable approved modules.', true, true, true),
('admin.audit.read', 'View admin audit', 'View scope-safe administrative audit evidence.', true, true, true),
('admin.database.read', 'View database status', 'View read-only PostgreSQL capacity, migration, object, and RLS status.', true, false, false),
('admin.database.manage', 'Manage database', 'Browse tables and execute PostgreSQL statements from Platform administration.', true, false, false)
ON CONFLICT (permission_key) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    platform_allowed = EXCLUDED.platform_allowed,
    network_allowed = EXCLUDED.network_allowed,
    site_allowed = EXCLUDED.site_allowed;

-- One role model for every scope: Platform roles have network_id NULL.
INSERT INTO role
    (id, network_id, site_id, space_entity_id, scope_type, role_key, name, description, is_system)
VALUES
(1, NULL, NULL, NULL, 'platform', 'platform_administrator', 'Platform Administrator', 'Full AlumniCommons Platform administration.', true),
(10, 1, NULL, NULL, 'network', 'network_administrator', 'Network Administrator', 'Full TECNAA Network administration.', true),
(11, 1, 11, NULL, 'site', 'site_administrator', 'Site Administrator', 'TECNAA member area administration.', true),
(12, 2, NULL, NULL, 'network', 'network_administrator', 'Network Administrator', 'Full ATEB Network administration.', true),
(13, 2, 21, NULL, 'site', 'site_administrator', 'Site Administrator', 'ATEB member area administration.', true),
(14, 1, NULL, NULL, 'network', 'moderator', 'Moderator', 'TECNAA content and member moderation.', true),
(15, 2, NULL, NULL, 'network', 'moderator', 'Moderator', 'ATEB content and member moderation.', true)
ON CONFLICT (id) DO UPDATE SET
    network_id = EXCLUDED.network_id,
    site_id = EXCLUDED.site_id,
    space_entity_id = EXCLUDED.space_entity_id,
    scope_type = EXCLUDED.scope_type,
    role_key = EXCLUDED.role_key,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    is_system = EXCLUDED.is_system;

INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 1, permission_key, true FROM permission_catalog WHERE platform_allowed
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 10, permission_key, true FROM permission_catalog WHERE network_allowed
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 12, permission_key, true FROM permission_catalog WHERE network_allowed
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 11, permission_key, true FROM permission_catalog WHERE site_allowed
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 13, permission_key, true FROM permission_catalog WHERE site_allowed
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 14, permission_key, true FROM permission_catalog
WHERE permission_key IN ('cms.moderate', 'cms.content.read', 'admin.dashboard.read')
ON CONFLICT (role_id, permission_key) DO NOTHING;
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT 15, permission_key, true FROM permission_catalog
WHERE permission_key IN ('cms.moderate', 'cms.content.read', 'admin.dashboard.read')
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- Platform assignments carry no membership; tenant assignments reference the
-- root membership, which supplies the Network boundary.
INSERT INTO role_assignment (id, account_id, membership_id, role_id, network_id, granted_by_account_id) VALUES
(1, 101, NULL, 1, NULL, 101),
(10, 111, 1, 10, 1, 101),
(11, 111, 1, 11, 1, 101),
(12, 121, 3, 12, 2, 101),
(13, 121, 3, 13, 2, 101)
ON CONFLICT (id) DO UPDATE SET
    account_id = EXCLUDED.account_id,
    membership_id = EXCLUDED.membership_id,
    role_id = EXCLUDED.role_id,
    network_id = EXCLUDED.network_id,
    granted_by_account_id = EXCLUDED.granted_by_account_id;

-- 11. Page Builder Blocks (subject_entity_id -> site entity ids)
INSERT INTO page_block (id, network_id, subject_entity_id, block_type, sort_order) VALUES
(1, 1, 12, 'HeroBanner', 1),
(2, 1, 12, 'ArticleGrid', 2),
(3, 2, 22, 'HeroBanner', 1),
(4, 2, 22, 'ArticleGrid', 2),
(5, 3, 31, 'HeroBanner', 1)
ON CONFLICT (id) DO NOTHING;

-- Bump every identity sequence past the explicit seed ids so runtime inserts
-- never collide with seeded rows. Derived from the catalog rather than a
-- hand-maintained list, so new seeded tables cannot be missed.
DO $$
DECLARE
    seq RECORD;
BEGIN
    FOR seq IN
        SELECT t.table_name, c.column_name
        FROM information_schema.tables t
        JOIN information_schema.columns c
          ON c.table_schema = t.table_schema AND c.table_name = t.table_name
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND (c.is_identity = 'YES' OR c.column_default LIKE 'nextval%')
    LOOP
        EXECUTE format(
            'SELECT setval(pg_get_serial_sequence(%L, %L), COALESCE((SELECT MAX(%I) FROM %I), 1))',
            seq.table_name, seq.column_name, seq.column_name, seq.table_name
        );
    END LOOP;
END $$;
