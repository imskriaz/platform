-- +migrate Up
-- Profiles were previously always on. The Plugin cutover preserves that
-- behavior as an explicit Platform lifecycle default.

INSERT INTO plugins
    (network_id, site_id, plugin_key, status)
VALUES
    (NULL, NULL, 'profile', 'enabled')
ON CONFLICT (network_id, site_id, plugin_key) DO UPDATE SET
    status = EXCLUDED.status,
    updated_at = NOW()
WHERE plugins.status IS DISTINCT FROM EXCLUDED.status;

-- +migrate Down
DELETE FROM plugins
WHERE network_id IS NULL
  AND site_id IS NULL
  AND plugin_key = 'profile';
