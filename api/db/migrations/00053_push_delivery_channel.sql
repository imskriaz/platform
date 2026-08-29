-- +migrate Up
-- Push uses the same channel, encrypted outbox, lease, retry, and driver
-- authorities as mail/SMS/WhatsApp. The provider endpoint is configured at
-- Platform or Network scope; recipient device tokens remain encrypted inside
-- the existing per-delivery payload envelope.
INSERT INTO channels (
    network_id, site_id, channel_key, channel_type, driver_key, name, status, priority
) SELECT
    NULL, NULL, 'core.push', 'push', 'core.http-json', 'Push', 'disabled', 100
WHERE NOT EXISTS (
    SELECT 1 FROM channels
    WHERE network_id IS NULL AND site_id IS NULL AND channel_key = 'core.push'
);

-- +migrate Down
DELETE FROM channels
WHERE network_id IS NULL
  AND site_id IS NULL
  AND channel_key = 'core.push'
  AND channel_type = 'push'
  AND status = 'disabled';
