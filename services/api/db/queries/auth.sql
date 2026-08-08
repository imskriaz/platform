-- name: ListPermissionKeys :many
SELECT permission_key::TEXT
FROM permission_catalog
ORDER BY permission_key;
