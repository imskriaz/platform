-- name: ResolveActiveSiteByAddress :one
SELECT hostname,
       path_prefix,
       network_id,
       site_id,
       network_name,
       site_name,
       site_surface
FROM active_site_resolution
WHERE hostname = LOWER(sqlc.arg(hostname))
  AND (
      path_prefix = '/'
      OR sqlc.arg(request_path)::TEXT = path_prefix
      OR sqlc.arg(request_path)::TEXT LIKE path_prefix || '/%'
  )
ORDER BY LENGTH(path_prefix) DESC
LIMIT 1;

-- name: ActiveSiteHostnameExists :one
SELECT EXISTS (
    SELECT 1 FROM active_site_resolution
    WHERE hostname = LOWER(sqlc.arg(hostname))
)::BOOLEAN;
