-- +migrate Up
-- Existing notification rows and encrypted metadata remain the only outbox
-- authorities. Admission samples stop at their configured per-Network ceiling.
CREATE INDEX notifications_outbox_active_capacity_idx ON notifications (network_id, id)
  WHERE delivery_status IN ('pending', 'sending');
CREATE INDEX notification_meta_outbox_payload_capacity_idx ON notification_meta (network_id, notification_id)
  WHERE meta_key = 'delivery_payload' AND value_kind = 'text';
CREATE POLICY notification_meta_worker_discovery ON notification_meta FOR SELECT
  USING (app_is_notification_worker() AND meta_key = 'delivery_payload' AND value_kind = 'text');

-- +migrate Down
DROP POLICY notification_meta_worker_discovery ON notification_meta;
DROP INDEX notification_meta_outbox_payload_capacity_idx;
DROP INDEX notifications_outbox_active_capacity_idx;
