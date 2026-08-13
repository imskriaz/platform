-- name: ListRoleOverrideRows :many
SELECT role.id::TEXT AS role_id,
       role.scope_type,
       COALESCE(role.network_id::TEXT, '')::TEXT AS network_id,
       COALESCE(role.site_id::TEXT, '')::TEXT AS site_id,
       role.role_key,
       role.updated_at AS role_updated_at,
       (grant_row.id IS NOT NULL)::BOOLEAN AS has_capability,
       COALESCE(grant_row.capability_key, '')::TEXT AS capability_key,
       COALESCE(grant_row.capability_action, '')::TEXT AS capability_action,
       COALESCE(grant_row.effect, FALSE)::BOOLEAN AS effect,
       grant_row.updated_at AS capability_updated_at
FROM roles AS role
LEFT JOIN role_capabilities AS grant_row ON grant_row.role_id = role.id
WHERE role.role_key = ANY(sqlc.arg(role_keys)::TEXT[])
  AND (
      (role.scope_type = 'platform')
      OR (
          sqlc.arg(network_id)::TEXT <> ''
          AND role.scope_type = 'network'
          AND role.network_id = sqlc.arg(network_id)::TEXT::BIGINT
          AND role.site_id IS NULL
      )
      OR (
          sqlc.arg(site_id)::TEXT <> ''
          AND role.scope_type = 'site'
          AND role.network_id = sqlc.arg(network_id)::TEXT::BIGINT
          AND role.site_id = sqlc.arg(site_id)::TEXT::BIGINT
      )
  )
ORDER BY role.role_key,
         CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
         grant_row.capability_key,
         grant_row.capability_action
LIMIT 10001;

-- name: LockRoleOverrides :exec
SELECT pg_advisory_xact_lock(hashtextextended(
    CONCAT_WS(':',
        'alumnicommons.roles.overrides',
        sqlc.arg(scope_type)::TEXT,
        sqlc.arg(network_id)::TEXT,
        sqlc.arg(site_id)::TEXT,
        sqlc.arg(role_key)::TEXT
    ),
    0
));

-- name: UpsertRoleScope :one
INSERT INTO roles (scope_type, network_id, site_id, role_key)
VALUES (
    sqlc.arg(scope_type),
    NULLIF(sqlc.arg(network_id)::TEXT, '')::BIGINT,
    NULLIF(sqlc.arg(site_id)::TEXT, '')::BIGINT,
    sqlc.arg(role_key)
)
ON CONFLICT (scope_type, network_id, site_id, role_key) DO UPDATE SET
    updated_at = roles.updated_at
RETURNING id::TEXT;

-- name: DeleteRoleCapabilities :execrows
DELETE FROM role_capabilities
WHERE role_id = sqlc.arg(role_id)::TEXT::BIGINT;

-- name: InsertRoleCapabilities :execrows
INSERT INTO role_capabilities (
    role_id,
    capability_key,
    capability_action,
    effect
)
SELECT sqlc.arg(role_id)::TEXT::BIGINT,
       UNNEST(sqlc.arg(capability_keys)::TEXT[]),
       UNNEST(sqlc.arg(capability_actions)::TEXT[]),
       UNNEST(sqlc.arg(effects)::BOOLEAN[]);

-- name: DeleteEmptyRoleScope :execrows
DELETE FROM roles AS role
WHERE role.scope_type = sqlc.arg(scope_type)
  AND role.network_id IS NOT DISTINCT FROM NULLIF(sqlc.arg(network_id)::TEXT, '')::BIGINT
  AND role.site_id IS NOT DISTINCT FROM NULLIF(sqlc.arg(site_id)::TEXT, '')::BIGINT
  AND role.role_key = sqlc.arg(role_key)
  AND role.definition_state = 'inherit'
  AND NOT EXISTS (
      SELECT 1 FROM role_capabilities WHERE role_id = role.id
  );
