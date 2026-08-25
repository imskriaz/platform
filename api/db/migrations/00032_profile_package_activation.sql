-- +migrate Up
-- Profile was previously an always-on core feature. Its module cutover keeps
-- that behavior as an explicit Platform lifecycle default.

INSERT INTO packages
    (network_id, site_id, package_key, package_type, status)
VALUES
    (NULL, NULL, 'profile', 'module', 'enabled')
ON CONFLICT (network_id, site_id, package_key) DO UPDATE SET
    package_type = EXCLUDED.package_type,
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE (packages.package_type, packages.status)
    IS DISTINCT FROM (EXCLUDED.package_type, EXCLUDED.status);

-- +migrate Down
DELETE FROM packages
WHERE network_id IS NULL
  AND site_id IS NULL
  AND package_key = 'profile';
