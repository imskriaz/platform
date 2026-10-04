-- +migrate Up
-- Delivery payloads already contain the actual subject. Redact metadata without
-- changing encrypted envelopes, request hashes, leases or replay identity.
DO $$
DECLARE
    previous_admin TEXT := current_setting('app.is_platform_admin', true);
BEGIN
    PERFORM set_config('app.is_platform_admin', 'true', true);
    UPDATE notifications SET title = 'Sensitive notification'
    WHERE sensitive AND title <> 'Sensitive notification';
    PERFORM set_config('app.is_platform_admin', COALESCE(previous_admin, 'false'), true);
END $$;

ALTER TABLE notifications ADD CONSTRAINT notifications_sensitive_subject_check
    CHECK (NOT sensitive OR title = 'Sensitive notification');

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00086_sensitive_notification_subject is an irreversible privacy migration';
END $$;
