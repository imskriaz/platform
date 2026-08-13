-- name: ListActiveSiteRoutesByOrigin :many
SELECT url,
       origin,
       path_prefix,
       network_id,
       site_id,
       network_name,
       site_name,
       site_surface,
       icon_url::TEXT AS icon_url
FROM active_site_resolution
WHERE origin = sqlc.arg(request_origin)::TEXT
ORDER BY LENGTH(path_prefix) DESC
LIMIT 16;

-- name: ResolveActiveSiteByURL :one
SELECT url,
       origin,
       path_prefix,
       network_id,
       site_id,
       network_name,
       site_name,
       site_surface,
       icon_url::TEXT AS icon_url
FROM active_site_resolution
WHERE origin = sqlc.arg(request_origin)::TEXT
  AND (
      path_prefix = '/'
      OR sqlc.arg(request_path)::TEXT = path_prefix
      OR sqlc.arg(request_path)::TEXT LIKE path_prefix || '/%'
  )
ORDER BY LENGTH(path_prefix) DESC
LIMIT 1;
