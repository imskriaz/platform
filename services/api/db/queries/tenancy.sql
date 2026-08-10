-- name: ResolveActiveSiteByAddress :one
SELECT resolved.network_id,
       resolved.site_id,
       resolved.network_name,
       resolved.site_name,
       resolved.site_surface,
       resolved.path_prefix
FROM active_site_domain_resolution AS resolved
WHERE resolved.hostname = LOWER(sqlc.arg(hostname))
  AND resolved.path_prefix = ANY(sqlc.arg(path_prefixes)::TEXT[])
ORDER BY CHAR_LENGTH(resolved.path_prefix) DESC
LIMIT 1;

-- name: ActiveSiteHostnameExists :one
SELECT EXISTS (
    SELECT 1
    FROM active_site_domain_resolution
    WHERE hostname = LOWER(sqlc.arg(hostname))
)::BOOLEAN;
