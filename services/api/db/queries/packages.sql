-- name: ListPackageLifecycleRows :many
SELECT id::TEXT AS id,
       COALESCE(network_id::TEXT, '')::TEXT AS network_id,
       COALESCE(site_id::TEXT, '')::TEXT AS site_id,
       package_key,
       package_type,
       status,
       updated_at
FROM packages
WHERE (network_id IS NULL AND site_id IS NULL)
   OR (sqlc.arg(network_id)::TEXT <> ''
       AND network_id = sqlc.arg(network_id)::BIGINT
       AND site_id IS NULL)
   OR (sqlc.arg(site_id)::TEXT <> ''
       AND network_id = sqlc.arg(network_id)::BIGINT
       AND site_id = sqlc.arg(site_id)::BIGINT)
ORDER BY package_key,
         CASE WHEN site_id IS NOT NULL THEN 2 WHEN network_id IS NOT NULL THEN 1 ELSE 0 END
LIMIT 10001;

-- name: ListPackageLifecycleRowsByKeys :many
SELECT id::TEXT AS id,
       COALESCE(network_id::TEXT, '')::TEXT AS network_id,
       COALESCE(site_id::TEXT, '')::TEXT AS site_id,
       package_key,
       package_type,
       status,
       updated_at
FROM packages
WHERE package_key = ANY(sqlc.arg(package_keys)::TEXT[])
  AND (
      (network_id IS NULL AND site_id IS NULL)
      OR (sqlc.arg(network_id)::TEXT <> ''
          AND network_id = sqlc.arg(network_id)::BIGINT
          AND site_id IS NULL)
      OR (sqlc.arg(site_id)::TEXT <> ''
          AND network_id = sqlc.arg(network_id)::BIGINT
          AND site_id = sqlc.arg(site_id)::BIGINT)
  )
ORDER BY package_key,
         CASE WHEN site_id IS NOT NULL THEN 2 WHEN network_id IS NOT NULL THEN 1 ELSE 0 END
LIMIT 3001;

-- name: LockPackageLifecycle :exec
SELECT pg_advisory_xact_lock(hashtextextended('alumnicommons.package.lifecycle', 0));

-- name: SiteBelongsToNetwork :one
SELECT EXISTS (
    SELECT 1
    FROM sites
    WHERE id = sqlc.arg(site_id)::TEXT::BIGINT
      AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
)::BOOLEAN;

-- name: NetworkExists :one
SELECT EXISTS (
    SELECT 1
    FROM networks
    WHERE id = sqlc.arg(network_id)::TEXT::BIGINT
)::BOOLEAN;

-- name: ListPackageLifecycleDescendantsByKeys :many
SELECT id::TEXT AS id,
       COALESCE(network_id::TEXT, '')::TEXT AS network_id,
       COALESCE(site_id::TEXT, '')::TEXT AS site_id,
       package_key,
       package_type,
       status,
       updated_at
FROM packages
WHERE package_key = ANY(sqlc.arg(package_keys)::TEXT[])
  AND (
      (sqlc.arg(scope_type)::TEXT = 'platform' AND network_id IS NOT NULL)
      OR (
          sqlc.arg(scope_type)::TEXT = 'network'
          AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
          AND site_id IS NOT NULL
      )
  )
ORDER BY network_id NULLS FIRST, site_id NULLS FIRST, package_key
LIMIT 10001;

-- name: UpsertPackageLifecycle :one
INSERT INTO packages (network_id, site_id, package_key, package_type, status)
VALUES (
    NULLIF(sqlc.arg(network_id)::TEXT, '')::BIGINT,
    NULLIF(sqlc.arg(site_id)::TEXT, '')::BIGINT,
    sqlc.arg(package_key),
    sqlc.arg(package_type),
    sqlc.arg(status)
)
ON CONFLICT (network_id, site_id, package_key) DO UPDATE SET
    package_type = EXCLUDED.package_type,
    status = EXCLUDED.status,
    updated_at = CASE
        WHEN (packages.package_type, packages.status)
             IS DISTINCT FROM (EXCLUDED.package_type, EXCLUDED.status)
        THEN NOW()
        ELSE packages.updated_at
    END
RETURNING id::TEXT AS id,
          COALESCE(network_id::TEXT, '')::TEXT AS network_id,
          COALESCE(site_id::TEXT, '')::TEXT AS site_id,
          package_key,
          package_type,
          status,
          updated_at;

-- name: DeletePackageLifecycle :execrows
DELETE FROM packages
WHERE network_id IS NOT DISTINCT FROM NULLIF(sqlc.arg(network_id)::TEXT, '')::BIGINT
  AND site_id IS NOT DISTINCT FROM NULLIF(sqlc.arg(site_id)::TEXT, '')::BIGINT
  AND package_key = sqlc.arg(package_key);
