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
