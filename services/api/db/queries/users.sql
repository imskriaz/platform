-- Identity queries executed by the identity service inside tenant
-- transactions. Every row returned here comes from the database; nothing is
-- fabricated in Go.

-- name: ListTenantNetworks :many
SELECT n.entity_id::text AS id,
       n.name,
       n.slug,
       n.status,
       n.created_at,
       (SELECT COUNT(DISTINCT m.account_id)
          FROM membership m
         WHERE m.network_id = n.entity_id AND m.status = 'active') AS member_count,
       COALESCE((SELECT d.hostname
          FROM site_domain d
          JOIN site s ON s.entity_id = d.site_id
         WHERE s.network_id = n.entity_id AND d.is_primary AND d.status = 'active'
         ORDER BY d.id LIMIT 1), '')::text AS primary_domain
FROM network n
WHERE n.entity_id = sqlc.arg(network_id)::bigint
ORDER BY n.entity_id;

-- name: ListTenantSites :many
SELECT s.entity_id::text AS id,
       s.name,
       s.slug,
       s.status,
       s.updated_at,
       n.name AS network_name,
       COALESCE((SELECT d.hostname
          FROM site_domain d
         WHERE d.site_id = s.entity_id AND d.is_primary AND d.status = 'active'
         ORDER BY d.id LIMIT 1), '')::text AS primary_domain
FROM site s
JOIN network n ON n.entity_id = s.network_id
WHERE s.network_id = sqlc.arg(network_id)::bigint
ORDER BY s.entity_id;

-- name: ListTenantUsers :many
SELECT a.entity_id::text AS id,
       COALESCE(a.email, '') AS email,
       a.display_name,
       a.status,
       COALESCE((SELECT string_agg(r.name, ', ' ORDER BY r.id)
                   FROM role_assignment ra
                   JOIN role r ON r.id = ra.role_id
                  WHERE ra.membership_id = m.id), 'Member')::text AS role_name
FROM membership m
JOIN account a ON a.entity_id = m.account_id
WHERE m.network_id = sqlc.arg(network_id)::bigint AND m.status = 'active' AND m.space_entity_id IS NULL
ORDER BY a.entity_id;

-- name: ListTenantMembers :many
SELECT a.entity_id::text AS id,
       a.display_name,
       COALESCE(a.email, '') AS email,
       a.status,
       m.joined_at,
       COALESCE(m.member_slug, '') AS member_slug,
       COALESCE((SELECT string_agg(r.name, ', ' ORDER BY r.id)
                   FROM role_assignment ra
                   JOIN role r ON r.id = ra.role_id
                  WHERE ra.membership_id = m.id), 'Member')::text AS role_name,
       (SELECT COUNT(*)
          FROM membership sm
         WHERE sm.account_id = a.entity_id AND sm.network_id = m.network_id
           AND sm.space_entity_id IS NOT NULL AND sm.status = 'active') AS space_count
FROM membership m
JOIN account a ON a.entity_id = m.account_id
WHERE m.network_id = sqlc.arg(network_id)::bigint AND m.status = 'active' AND m.space_entity_id IS NULL
ORDER BY m.joined_at, a.entity_id;

-- name: ListTenantSpaces :many
SELECT s.entity_id::text AS id,
       s.network_id::text AS network_id,
       s.name,
       s.slug,
       s.space_type,
       (SELECT COUNT(*)
          FROM membership m
         WHERE m.space_entity_id = s.entity_id AND m.status = 'active') AS member_count
FROM space s
WHERE s.network_id = sqlc.arg(network_id)::bigint
ORDER BY s.entity_id;

-- name: ListTenantFields :many
SELECT f.id::text AS id,
       f.field_key,
       f.label,
       f.field_type,
       f.is_required,
       f.is_searchable,
       s.name AS schema_name
FROM field_def f
JOIN schema_def s ON s.id = f.schema_def_id
WHERE s.network_id IS NULL OR s.network_id = sqlc.arg(network_id)::bigint
ORDER BY f.id;

-- name: GetTenantMemberBySlug :one
SELECT a.entity_id::text AS id,
       a.display_name,
       a.status,
       m.joined_at,
       m.member_slug,
       COALESCE(m.headline, '') AS headline,
       COALESCE((SELECT string_agg(r.name, ', ' ORDER BY r.id)
                   FROM role_assignment ra
                   JOIN role r ON r.id = ra.role_id
                  WHERE ra.membership_id = m.id), 'Member')::text AS role_name,
       (SELECT COUNT(*)
          FROM membership sm
         WHERE sm.account_id = a.entity_id AND sm.network_id = m.network_id
           AND sm.space_entity_id IS NOT NULL AND sm.status = 'active') AS space_count
FROM membership m
JOIN account a ON a.entity_id = m.account_id
WHERE m.network_id = sqlc.arg(network_id)::bigint
  AND LOWER(m.member_slug) = LOWER(sqlc.arg(member_slug))
  AND m.status = 'active'
  AND m.space_entity_id IS NULL;

-- name: GetMemberProfileFacts :one
-- display_name and headline are relational authorities (account, membership),
-- never profile value rows.
SELECT a.display_name,
       COALESCE(a.email, '') AS email,
       COALESCE(a.username, '') AS username,
       COALESCE(m.member_slug, '') AS member_slug,
       COALESCE(m.headline, '') AS headline
FROM account a
JOIN membership m ON m.account_id = a.entity_id
  AND m.network_id = sqlc.arg(network_id)::bigint
  AND m.space_entity_id IS NULL
WHERE a.entity_id = sqlc.arg(account_id)::bigint;

-- name: UpdateAccountDisplayName :exec
UPDATE account SET display_name = sqlc.arg(display_name)
WHERE entity_id = sqlc.arg(account_id)::bigint;

-- name: UpdateMembershipHeadline :exec
UPDATE membership SET headline = sqlc.narg(headline)
WHERE network_id = sqlc.arg(network_id)::bigint
  AND account_id = sqlc.arg(account_id)::bigint
  AND space_entity_id IS NULL;

-- name: GetAccountDisplayName :one
SELECT a.display_name
FROM account a
WHERE a.entity_id = sqlc.arg(account_id)::bigint;

-- name: CreateEntity :one
-- Account entities are global (network_id NULL); tenant-owned kinds always
-- carry their Network id.
INSERT INTO entity (network_id, kind, status, owner_entity_id)
VALUES (sqlc.narg(network_id)::bigint, sqlc.arg(kind), sqlc.arg(status), sqlc.narg(owner_entity_id)::bigint)
RETURNING id;

-- name: CreateAccount :one
INSERT INTO account (entity_id, email, display_name, status)
VALUES (sqlc.arg(entity_id)::bigint, sqlc.narg(email), sqlc.arg(display_name), sqlc.arg(status))
RETURNING entity_id;

-- name: CreateRootMembership :one
INSERT INTO membership (network_id, account_id, space_entity_id, member_slug, status)
VALUES (sqlc.arg(network_id)::bigint, sqlc.arg(account_id)::bigint, NULL, sqlc.narg(member_slug), 'invited')
RETURNING id;

-- name: CreateSpaceRow :one
INSERT INTO space (entity_id, network_id, name, slug, space_type, status)
VALUES (sqlc.arg(entity_id)::bigint, sqlc.arg(network_id)::bigint, sqlc.arg(name), sqlc.arg(slug), sqlc.arg(space_type), 'active')
RETURNING entity_id;
