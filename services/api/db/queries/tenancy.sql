-- name: ResolveActiveSiteByHostname :one
SELECT resolved.network_id,
       resolved.site_id,
       resolved.network_name,
       resolved.site_name,
       resolved.site_surface
FROM active_site_domain_resolution AS resolved
WHERE resolved.hostname = LOWER(sqlc.arg(hostname))
LIMIT 1;
