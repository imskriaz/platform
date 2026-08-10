-- name: GetPlatformDashboard :one
SELECT
    (SELECT COUNT(*) FROM network)::BIGINT AS network_count,
    (SELECT COUNT(*) FROM site)::BIGINT AS site_count,
    (SELECT COUNT(*) FROM site_domain WHERE status = 'active')::BIGINT AS active_domain_count,
    (SELECT COUNT(*) FROM membership WHERE status = 'active' AND space_entity_id IS NULL)::BIGINT AS active_member_count,
    (SELECT COUNT(*) FROM post WHERE status = 'published')::BIGINT AS published_content_count,
    (SELECT COUNT(*) FROM network WHERE primary_site_id IS NOT NULL)::BIGINT AS member_network_count;

-- name: ListPlatformNetworks :many
WITH site_counts AS (
    SELECT network_id, COUNT(*)::BIGINT AS site_count
    FROM site
    GROUP BY network_id
),
member_counts AS (
    SELECT network_id, COUNT(*)::BIGINT AS active_member_count
    FROM membership
    WHERE status = 'active' AND space_entity_id IS NULL
    GROUP BY network_id
)
SELECT n.entity_id::TEXT AS id,
       n.name,
       n.slug,
       n.status,
       n.default_locale,
       n.default_timezone,
       COALESCE(n.primary_site_id, 0)::BIGINT AS primary_site_id,
       COALESCE(primary_site.name, '') AS primary_site_name,
       COALESCE(primary_domain.hostname, '') AS primary_hostname,
       COALESCE(primary_domain.path_prefix, '/') AS primary_path,
       COALESCE(site_counts.site_count, 0)::BIGINT AS site_count,
       COALESCE(member_counts.active_member_count, 0)::BIGINT AS active_member_count,
       n.created_at,
       n.updated_at,
       COUNT(*) OVER()::BIGINT AS total_count
FROM network n
LEFT JOIN site primary_site
       ON primary_site.network_id = n.entity_id AND primary_site.entity_id = n.primary_site_id
LEFT JOIN site_domain primary_domain
       ON primary_domain.network_id = n.entity_id
      AND primary_domain.site_id = n.primary_site_id
      AND primary_domain.is_primary
      AND primary_domain.status = 'active'
LEFT JOIN site_counts ON site_counts.network_id = n.entity_id
LEFT JOIN member_counts ON member_counts.network_id = n.entity_id
ORDER BY n.name, n.entity_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: ListPlatformSites :many
SELECT s.entity_id::TEXT AS id,
       s.network_id::TEXT AS network_id,
       n.name AS network_name,
       s.name,
       s.slug,
       s.status,
       s.default_locale,
       CASE WHEN n.primary_site_id = s.entity_id THEN 'member' ELSE 'website' END AS site_surface,
       COALESCE(d.hostname, '') AS primary_hostname,
       COALESCE(d.path_prefix, '/') AS primary_path,
       s.created_at,
       s.updated_at,
       COUNT(*) OVER()::BIGINT AS total_count
FROM site s
JOIN network n ON n.entity_id = s.network_id
LEFT JOIN site_domain d
       ON d.network_id = s.network_id
      AND d.site_id = s.entity_id
      AND d.is_primary
      AND d.status = 'active'
ORDER BY n.name, s.name, s.entity_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CreatePlatformEntity :one
INSERT INTO entity (network_id, kind, status)
VALUES (sqlc.narg(network_id)::BIGINT, sqlc.arg(kind), 'active')
RETURNING id;

-- name: CreatePlatformNetwork :one
INSERT INTO network (entity_id, name, slug, status, default_locale, default_timezone)
VALUES (sqlc.arg(entity_id), sqlc.arg(name), sqlc.arg(slug), 'active', sqlc.arg(default_locale), sqlc.arg(default_timezone))
RETURNING entity_id;

-- name: CreatePlatformSite :one
INSERT INTO site (entity_id, network_id, name, slug, status, default_locale)
VALUES (sqlc.arg(entity_id), sqlc.arg(network_id), sqlc.arg(name), sqlc.arg(slug), 'active', sqlc.arg(default_locale))
RETURNING entity_id;

-- name: CreatePlatformSiteAddress :one
INSERT INTO site_domain (network_id, site_id, hostname, path_prefix, status, is_primary, verified_at)
VALUES (sqlc.arg(network_id), sqlc.arg(site_id), sqlc.arg(hostname), sqlc.arg(path_prefix), 'active', TRUE, NOW())
RETURNING id;

-- name: LockPlatformSiteForUpdate :one
SELECT s.entity_id,
       s.network_id,
       s.name,
       s.slug,
       s.status,
       s.default_locale,
       d.id AS domain_id,
       d.hostname,
       d.path_prefix
FROM site s
JOIN site_domain d
  ON d.network_id = s.network_id
 AND d.site_id = s.entity_id
 AND d.is_primary
WHERE s.entity_id = sqlc.arg(site_id)
FOR UPDATE OF s, d;

-- name: UpdatePlatformSite :exec
UPDATE site
SET name = sqlc.arg(name),
    slug = sqlc.arg(slug),
    status = sqlc.arg(status),
    default_locale = sqlc.arg(default_locale),
    updated_at = NOW()
WHERE entity_id = sqlc.arg(site_id);

-- name: UpdatePlatformSiteAddress :exec
UPDATE site_domain
SET hostname = sqlc.arg(hostname),
    path_prefix = sqlc.arg(path_prefix),
    status = 'active',
    verified_at = NOW()
WHERE id = sqlc.arg(domain_id);

-- name: ListSiteRoleAssignmentsForMove :many
SELECT ra.account_id,
       ra.role_id,
       ra.expires_at,
       ra.granted_by_account_id
FROM role_assignment ra
JOIN role r ON r.id = ra.role_id
WHERE r.site_id = sqlc.arg(site_id)
  AND r.scope_type = 'site'
FOR UPDATE OF ra;

-- name: DeleteSiteRoleAssignmentsForMove :exec
DELETE FROM role_assignment ra
USING role r
WHERE ra.role_id = r.id
  AND r.site_id = sqlc.arg(site_id)
  AND r.scope_type = 'site';

-- name: ClearMovedSiteAsPrimary :exec
UPDATE network
SET primary_site_id = NULL,
    updated_at = NOW()
WHERE primary_site_id = sqlc.arg(site_id);

-- name: MovePlatformSiteToNetwork :exec
UPDATE site
SET network_id = sqlc.arg(network_id),
    updated_at = NOW()
WHERE entity_id = sqlc.arg(site_id);

-- name: MovePlatformSiteEntityToNetwork :exec
UPDATE entity
SET network_id = sqlc.arg(network_id),
    updated_at = NOW()
WHERE id = sqlc.arg(site_id)
  AND kind = 'site';

-- name: RestoreSiteRoleAssignmentAfterMove :exec
INSERT INTO role_assignment (
    account_id, membership_id, role_id, network_id, expires_at, granted_by_account_id
)
VALUES (
    sqlc.arg(account_id), sqlc.arg(membership_id), sqlc.arg(role_id),
    sqlc.arg(network_id), sqlc.narg(expires_at), sqlc.narg(granted_by_account_id)
);

-- name: FindAccountByEmailForPlatform :one
SELECT entity_id
FROM account
WHERE LOWER(email) = LOWER(sqlc.arg(email))
LIMIT 1;

-- name: CreatePlatformAccount :one
WITH account_entity AS (
    INSERT INTO entity (network_id, kind, status)
    VALUES (NULL, 'account', 'active')
    RETURNING id
), created_account AS (
    INSERT INTO account (entity_id, email, display_name, status)
    SELECT id, sqlc.arg(email), sqlc.arg(display_name), 'active'
    FROM account_entity
    RETURNING entity_id
)
INSERT INTO user_identity (account_id, identity_type, identifier, is_verified)
SELECT entity_id, 'email', sqlc.arg(email), FALSE
FROM created_account
RETURNING account_id;

-- name: EnsureRootMembership :one
INSERT INTO membership (network_id, account_id, status, profile_status)
VALUES (sqlc.arg(network_id), sqlc.arg(account_id), 'active', 'incomplete')
ON CONFLICT (network_id, account_id) WHERE space_entity_id IS NULL
DO UPDATE SET status = 'active', updated_at = NOW()
RETURNING id;

-- name: EnsureScopedAdministratorRole :one
INSERT INTO role (network_id, site_id, scope_type, role_key, name, description, is_system)
VALUES (
    sqlc.arg(network_id),
    sqlc.narg(site_id)::BIGINT,
    sqlc.arg(scope_type),
    sqlc.arg(role_key),
    sqlc.arg(name),
    sqlc.arg(description),
    TRUE
)
ON CONFLICT (network_id, site_id, space_entity_id, role_key)
DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
RETURNING id;

-- name: GrantAllowedPermissionsToRole :exec
INSERT INTO role_permission (role_id, permission_key, is_grant)
SELECT sqlc.arg(role_id), permission_key, TRUE
FROM permission_catalog
WHERE (sqlc.arg(scope_type) = 'network' AND network_allowed)
   OR (sqlc.arg(scope_type) = 'site' AND site_allowed)
ON CONFLICT (role_id, permission_key)
DO UPDATE SET is_grant = TRUE;

-- name: EnsureAdministratorAssignment :exec
INSERT INTO role_assignment (account_id, membership_id, role_id, network_id, granted_by_account_id)
VALUES (sqlc.arg(account_id), sqlc.arg(membership_id), sqlc.arg(role_id), sqlc.arg(network_id), sqlc.arg(granted_by_account_id))
ON CONFLICT (membership_id, role_id) WHERE membership_id IS NOT NULL
DO UPDATE SET account_id = EXCLUDED.account_id,
              granted_by_account_id = EXCLUDED.granted_by_account_id,
              assigned_at = NOW(),
              expires_at = NULL;

-- name: InsertPlatformProvisioningAudit :exec
INSERT INTO audit_log (
    network_id, site_id, actor_account_id, action_key, subject_type,
    subject_id, correlation_id, after_json
)
VALUES (
    sqlc.arg(network_id),
    sqlc.narg(site_id)::BIGINT,
    sqlc.arg(actor_account_id),
    sqlc.arg(action_key),
    sqlc.arg(subject_type),
    sqlc.arg(subject_id),
    sqlc.arg(correlation_id),
    sqlc.arg(after_json)::JSONB
);

-- name: InsertPlatformSiteUpdateAudit :exec
INSERT INTO audit_log (
    network_id, site_id, actor_account_id, action_key, subject_type,
    subject_id, correlation_id, before_json, after_json
)
VALUES (
    sqlc.arg(network_id), sqlc.arg(site_id), sqlc.arg(actor_account_id),
    'site.updated', 'site', sqlc.arg(subject_id), sqlc.arg(correlation_id),
    sqlc.arg(before_json)::JSONB, sqlc.arg(after_json)::JSONB
);

-- name: LockNetworkPrimarySite :one
SELECT entity_id::TEXT AS network_id,
       COALESCE(primary_site_id, 0)::BIGINT AS primary_site_id
FROM network
WHERE entity_id = sqlc.arg(network_id)::BIGINT
FOR UPDATE;

-- name: LockPlatformSiteInNetwork :one
SELECT entity_id
FROM site
WHERE entity_id = sqlc.arg(site_id)::BIGINT
  AND network_id = sqlc.arg(network_id)::BIGINT
  AND status = 'active'
FOR SHARE;

-- name: SetNetworkPrimarySite :exec
UPDATE network
SET primary_site_id = sqlc.narg(primary_site_id)::BIGINT,
    updated_at = NOW()
WHERE entity_id = sqlc.arg(network_id)::BIGINT;

-- name: InsertPlatformPrimarySiteAudit :exec
INSERT INTO audit_log (
    network_id, site_id, actor_account_id, action_key, subject_type,
    subject_id, correlation_id, before_json, after_json
)
VALUES (
    sqlc.arg(network_id)::BIGINT,
    sqlc.narg(site_id)::BIGINT,
    sqlc.arg(actor_account_id)::BIGINT,
    'network.primary_site.changed',
    'network',
    sqlc.arg(network_id)::BIGINT,
    sqlc.arg(correlation_id),
    sqlc.arg(before_json)::JSONB,
    sqlc.arg(after_json)::JSONB
);
