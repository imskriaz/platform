-- +migrate Up
-- Delivery is a trusted application capability, separate from administrator
-- authority and disabled for every transaction unless explicitly requested.
CREATE OR REPLACE FUNCTION app_is_notification_delivery()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.notification_delivery', true), ''), 'false') = 'true'
$$;

CREATE OR REPLACE FUNCTION app_is_notification_worker()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.notification_worker', true), ''), 'false') = 'true'
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM channels WHERE site_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Site-scoped channels must be removed before the Platform/Network channel cutover';
    END IF;
    IF EXISTS (
        SELECT 1 FROM channels
        WHERE channel_key !~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'
    ) THEN
        RAISE EXCEPTION 'Invalid channel keys must be corrected before the Platform/Network channel cutover';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM channels
        GROUP BY network_id, channel_key
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate Network channel keys must be consolidated before the Platform/Network channel cutover';
    END IF;
END $$;

-- Channel configuration has one Platform default and optional exact Network
-- overrides. Site-specific transports would create a competing authority.
DROP POLICY channel_meta_admin_access ON channel_meta;
DROP POLICY channels_admin_access ON channels;
ALTER TABLE notifications DROP CONSTRAINT notifications_channel_fk;
ALTER TABLE notifications DROP CONSTRAINT notifications_recipient_fk;
ALTER TABLE channel_meta DROP CONSTRAINT channel_meta_channel_fk;
ALTER TABLE channel_meta DROP CONSTRAINT channel_meta_key_unique;
ALTER TABLE channels DROP CONSTRAINT channels_id_network_unique;
ALTER TABLE channels DROP CONSTRAINT channels_scope_key_unique;

ALTER TABLE channels ALTER COLUMN network_id DROP NOT NULL;
ALTER TABLE channel_meta DROP COLUMN network_id;

ALTER TABLE channels
    ADD CONSTRAINT channels_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, channel_key);
ALTER TABLE channel_meta
    ADD CONSTRAINT channel_meta_channel_fk FOREIGN KEY (channel_id)
        REFERENCES channels(id) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT channel_meta_key_unique UNIQUE (channel_id, meta_key);
ALTER TABLE notifications
    ADD CONSTRAINT notifications_channel_fk FOREIGN KEY (channel_id)
        REFERENCES channels(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT notifications_recipient_fk FOREIGN KEY (recipient_user_id)
        REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE channels
    ADD CONSTRAINT channels_network_scope_check CHECK (site_id IS NULL),
    ADD CONSTRAINT channels_key_check
        CHECK (channel_key ~ '^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
    ADD CONSTRAINT channels_sender_identity_check
        CHECK (
            sender_identity IS NULL
            OR (
                sender_identity = BTRIM(sender_identity)
                AND sender_identity <> ''
                AND OCTET_LENGTH(sender_identity) <= 255
            )
        );

ALTER TABLE channels
    ADD COLUMN revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0);
CREATE OR REPLACE FUNCTION bump_channel_revision()
RETURNS TRIGGER AS $$
BEGIN
    NEW.revision := OLD.revision + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER channels_revision BEFORE UPDATE ON channels
    FOR EACH ROW EXECUTE FUNCTION bump_channel_revision();

CREATE POLICY channels_admin_access ON channels FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            app_is_network_admin()
            AND network_id IS NOT NULL
            AND app_network_matches(network_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            app_is_network_admin()
            AND network_id IS NOT NULL
            AND app_network_matches(network_id)
        )
    );
CREATE POLICY channel_meta_admin_access ON channel_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND channels.network_id IS NOT NULL
              AND app_is_network_admin()
              AND app_network_matches(channels.network_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND channels.network_id IS NOT NULL
              AND app_is_network_admin()
              AND app_network_matches(channels.network_id)
        )
    );
CREATE POLICY channels_network_inherited_read ON channels FOR SELECT
    USING (network_id IS NULL AND app_is_network_admin());
CREATE POLICY channel_meta_network_inherited_read ON channel_meta FOR SELECT
    USING (
        app_is_network_admin()
        AND EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND channels.network_id IS NULL
        )
    );

INSERT INTO channels (
    network_id, site_id, channel_key, channel_type, driver_key, name, status, priority
) VALUES
    (NULL, NULL, 'core.mail', 'mail', 'core.http-json', 'Mail', 'disabled', 100),
    (NULL, NULL, 'core.sms', 'sms', 'core.http-json', 'SMS', 'disabled', 100),
    (NULL, NULL, 'core.whatsapp', 'whatsapp', 'core.http-json', 'WhatsApp', 'disabled', 100)
ON CONFLICT (network_id, channel_key) DO NOTHING;

ALTER TABLE notifications
    ALTER COLUMN recipient_user_id DROP NOT NULL,
    ADD COLUMN recipient_address VARCHAR(320),
    ADD COLUMN visibility VARCHAR(20) NOT NULL DEFAULT 'inbox'
        CHECK (visibility IN ('inbox', 'delivery_only')),
    ADD COLUMN sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN idempotency_key VARCHAR(128),
    ADD COLUMN request_hash VARCHAR(64),
    ADD COLUMN attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 10),
    ADD COLUMN last_attempt_at TIMESTAMPTZ,
    ADD COLUMN next_attempt_at TIMESTAMPTZ,
    ADD COLUMN delivery_lease_token UUID,
    ADD COLUMN delivery_lease_expires_at TIMESTAMPTZ,
    ADD COLUMN expires_at TIMESTAMPTZ,
    ADD COLUMN driver_owner VARCHAR(80) NOT NULL DEFAULT 'core'
        CHECK (driver_owner ~ '^[a-z][a-z0-9_-]{1,79}$'),
    ADD COLUMN provider_message_id VARCHAR(255),
    ADD CONSTRAINT notifications_recipient_address_check CHECK (
        recipient_address IS NULL
        OR (
            recipient_address = BTRIM(recipient_address)
            AND recipient_address <> ''
            AND OCTET_LENGTH(recipient_address) <= 320
        )
    ),
    ADD CONSTRAINT notifications_visibility_recipient_check CHECK (
        visibility = 'delivery_only' OR recipient_user_id IS NOT NULL
    ),
    ADD CONSTRAINT notifications_sensitive_body_check CHECK (
        NOT sensitive OR body = 'Sensitive notification content was redacted.'
    ),
    ADD CONSTRAINT notifications_expiry_check CHECK (
        expires_at IS NULL OR expires_at > created_at
    ),
    ADD CONSTRAINT notifications_lease_order_check CHECK (
        delivery_lease_expires_at IS NULL
        OR (last_attempt_at IS NOT NULL AND delivery_lease_expires_at > last_attempt_at)
    );

UPDATE notifications
SET idempotency_key = 'existing.notification.' || id::TEXT,
    request_hash = REPEAT('0', 64)
WHERE idempotency_key IS NULL OR request_hash IS NULL;

ALTER TABLE notifications
    ALTER COLUMN idempotency_key SET NOT NULL,
    ALTER COLUMN request_hash SET NOT NULL,
    ADD CONSTRAINT notifications_idempotency_key_check
        CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
    ADD CONSTRAINT notifications_request_hash_check
        CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT notifications_provider_message_id_check CHECK (
        provider_message_id IS NULL
        OR (
            provider_message_id = BTRIM(provider_message_id)
            AND provider_message_id <> ''
            AND OCTET_LENGTH(provider_message_id) <= 255
        )
    ),
    ADD CONSTRAINT notifications_scope_idempotency_unique
        UNIQUE NULLS NOT DISTINCT (network_id, site_id, idempotency_key);

DROP INDEX notifications_recipient_inbox_idx;
DROP INDEX notifications_recipient_created_idx;
CREATE INDEX notifications_recipient_inbox_idx
    ON notifications (network_id, recipient_user_id, status, id DESC)
    WHERE visibility = 'inbox';
CREATE INDEX notifications_recipient_created_idx
    ON notifications (network_id, recipient_user_id, id DESC)
    WHERE visibility = 'inbox';

ALTER TABLE notifications DROP CONSTRAINT notifications_delivery_status_check;
ALTER TABLE notifications
    ADD CONSTRAINT notifications_delivery_status_check
        CHECK (delivery_status IN ('pending', 'sending', 'sent', 'delivered', 'failed'));

ALTER TABLE notifications DROP CONSTRAINT notifications_delivery_time_check;
UPDATE notifications
SET attempt_count = 1,
    last_attempt_at = COALESCE(delivered_at, sent_at, failed_at, created_at)
WHERE delivery_status IN ('sent', 'delivered', 'failed');
-- Pre-cutover pending rows have no recoverable encrypted payload snapshot.
-- Terminalize them deterministically instead of leaving permanent due work.
UPDATE notifications
SET delivery_status = 'failed', failed_at = NOW(), attempt_count = 1,
    last_attempt_at = NOW(), next_attempt_at = NULL
WHERE delivery_status = 'pending';
ALTER TABLE notifications
    ADD CONSTRAINT notifications_delivery_time_check CHECK (
        (delivery_status = 'pending'
            AND sent_at IS NULL AND delivered_at IS NULL AND failed_at IS NULL
            AND next_attempt_at IS NOT NULL
            AND delivery_lease_token IS NULL AND delivery_lease_expires_at IS NULL)
        OR (delivery_status = 'sending'
            AND sent_at IS NULL AND delivered_at IS NULL AND failed_at IS NULL
            AND last_attempt_at IS NOT NULL AND next_attempt_at IS NULL
            AND delivery_lease_token IS NOT NULL AND delivery_lease_expires_at IS NOT NULL)
        OR (delivery_status = 'sent'
            AND sent_at IS NOT NULL AND delivered_at IS NULL AND failed_at IS NULL
            AND last_attempt_at IS NOT NULL AND attempt_count > 0
            AND next_attempt_at IS NULL AND delivery_lease_token IS NULL
            AND delivery_lease_expires_at IS NULL)
        OR (delivery_status = 'delivered'
            AND sent_at IS NOT NULL AND delivered_at IS NOT NULL AND failed_at IS NULL
            AND last_attempt_at IS NOT NULL AND attempt_count > 0
            AND next_attempt_at IS NULL AND delivery_lease_token IS NULL
            AND delivery_lease_expires_at IS NULL)
        OR (delivery_status = 'failed'
            AND sent_at IS NULL AND delivered_at IS NULL AND failed_at IS NOT NULL
            AND last_attempt_at IS NOT NULL AND attempt_count > 0
            AND next_attempt_at IS NULL AND delivery_lease_token IS NULL
            AND delivery_lease_expires_at IS NULL)
    );

CREATE INDEX notifications_delivery_pending_scope_idx
    ON notifications (network_id, next_attempt_at, id)
    WHERE delivery_status = 'pending';
CREATE INDEX notifications_delivery_pending_global_idx
    ON notifications (next_attempt_at, network_id, id)
    WHERE delivery_status = 'pending';
CREATE INDEX notifications_delivery_lease_scope_idx
    ON notifications (network_id, delivery_lease_expires_at, id)
    WHERE delivery_status = 'sending';
CREATE INDEX notifications_delivery_lease_global_idx
    ON notifications (delivery_lease_expires_at, network_id, id)
    WHERE delivery_status = 'sending';
CREATE INDEX notifications_delivery_supersession_idx
    ON notifications (network_id, site_id, notification_type, recipient_address, id)
    WHERE visibility = 'delivery_only' AND delivery_status = 'pending';
CREATE INDEX notifications_delivery_retention_idx
    ON notifications (network_id, updated_at, id)
    WHERE visibility = 'delivery_only' AND delivery_status IN ('sent', 'delivered', 'failed');
CREATE INDEX notifications_delivery_retention_global_idx
    ON notifications (updated_at, network_id, id)
    WHERE visibility = 'delivery_only' AND delivery_status IN ('sent', 'delivered', 'failed');

ALTER TABLE notification_meta
    ADD CONSTRAINT notification_meta_delivery_payload_check CHECK (
        meta_key <> 'delivery_payload'
        OR (value_kind = 'text' AND value_text IS NOT NULL AND OCTET_LENGTH(value_text) <= 65536)
    );

-- Login email delivery uses the same canonical transport name as channels.
UPDATE otp SET channel_type = 'mail' WHERE channel_type = 'email';
CREATE INDEX otp_login_scope_rate_idx
    ON otp (network_id, site_id, created_at DESC)
    WHERE purpose = 'login';
CREATE INDEX otp_login_global_rate_idx
    ON otp (created_at, id)
    WHERE purpose = 'login';

CREATE POLICY channels_delivery_read ON channels FOR SELECT
    USING (
        app_is_notification_delivery()
        AND site_id IS NULL
        AND (network_id IS NULL OR app_network_matches(network_id))
    );
CREATE POLICY channel_meta_delivery_read ON channel_meta FOR SELECT
    USING (
        app_is_notification_delivery()
        AND EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND (channels.network_id IS NULL OR app_network_matches(channels.network_id))
        )
    );
CREATE POLICY packages_notification_delivery_read ON packages FOR SELECT
    USING (
        app_is_notification_delivery()
        AND site_id IS NULL
        AND (network_id IS NULL OR app_network_matches(network_id))
    );

DROP POLICY notifications_read ON notifications;
DROP POLICY notifications_update ON notifications;
CREATE POLICY notifications_read ON notifications FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            visibility = 'inbox'
            AND app_network_matches(network_id)
            AND app_user_matches(recipient_user_id)
        )
    );
CREATE POLICY notifications_update ON notifications FOR UPDATE
    USING (
        app_is_platform_admin()
        OR (
            visibility = 'inbox'
            AND app_network_matches(network_id)
            AND app_user_matches(recipient_user_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            visibility = 'inbox'
            AND app_network_matches(network_id)
            AND app_user_matches(recipient_user_id)
        )
    );

CREATE POLICY notifications_delivery_insert ON notifications FOR INSERT
    WITH CHECK (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notifications_delivery_update ON notifications FOR UPDATE
    USING (app_is_notification_delivery() AND app_network_matches(network_id))
    WITH CHECK (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notifications_delivery_read ON notifications FOR SELECT
    USING (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notifications_delivery_delete ON notifications FOR DELETE
    USING (
        app_is_notification_delivery()
        AND app_network_matches(network_id)
        AND visibility = 'delivery_only'
        AND delivery_status IN ('sent', 'delivered', 'failed')
    );
CREATE POLICY notifications_worker_discovery ON notifications FOR SELECT
    USING (app_is_notification_worker());
CREATE POLICY networks_notification_worker_discovery ON networks FOR SELECT
    USING (app_is_notification_worker());
CREATE POLICY notification_meta_delivery_insert ON notification_meta FOR INSERT
    WITH CHECK (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notification_meta_delivery_read ON notification_meta FOR SELECT
    USING (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notification_meta_delivery_delete ON notification_meta FOR DELETE
    USING (app_is_notification_delivery() AND app_network_matches(network_id));

CREATE OR REPLACE FUNCTION validate_notification_channel_scope()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM channels
        WHERE channels.id = NEW.channel_id
          AND channels.site_id IS NULL
          AND (channels.network_id IS NULL OR channels.network_id = NEW.network_id)
    ) THEN
        RAISE EXCEPTION 'notification channel is outside its Platform or Network scope';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION validate_notification_inbox_recipient()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.visibility = 'inbox' AND NOT EXISTS (
        SELECT 1 FROM user_data
        WHERE user_data.network_id = NEW.network_id
          AND user_data.membership_user_id = NEW.recipient_user_id
          AND user_data.record_type = 'membership'
          AND user_data.status = 'active'
    ) THEN
        RAISE EXCEPTION 'inbox notification recipient is not an active Network member';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER notifications_channel_scope
    BEFORE INSERT OR UPDATE OF network_id, channel_id ON notifications
    FOR EACH ROW EXECUTE FUNCTION validate_notification_channel_scope();
CREATE TRIGGER notifications_inbox_recipient
    BEFORE INSERT OR UPDATE OF network_id, recipient_user_id, visibility ON notifications
    FOR EACH ROW EXECUTE FUNCTION validate_notification_inbox_recipient();

CREATE OR REPLACE FUNCTION protect_notification_member_update()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT app_is_platform_admin() AND NOT app_is_notification_delivery() AND (
        NEW.network_id IS DISTINCT FROM OLD.network_id
        OR NEW.site_id IS DISTINCT FROM OLD.site_id
        OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
        OR NEW.recipient_user_id IS DISTINCT FROM OLD.recipient_user_id
        OR NEW.recipient_address IS DISTINCT FROM OLD.recipient_address
        OR NEW.notification_type IS DISTINCT FROM OLD.notification_type
        OR NEW.title IS DISTINCT FROM OLD.title
        OR NEW.body IS DISTINCT FROM OLD.body
        OR NEW.action_url IS DISTINCT FROM OLD.action_url
        OR NEW.visibility IS DISTINCT FROM OLD.visibility
        OR NEW.sensitive IS DISTINCT FROM OLD.sensitive
        OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
        OR NEW.request_hash IS DISTINCT FROM OLD.request_hash
        OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status
        OR NEW.attempt_count IS DISTINCT FROM OLD.attempt_count
        OR NEW.last_attempt_at IS DISTINCT FROM OLD.last_attempt_at
        OR NEW.next_attempt_at IS DISTINCT FROM OLD.next_attempt_at
        OR NEW.delivery_lease_token IS DISTINCT FROM OLD.delivery_lease_token
        OR NEW.delivery_lease_expires_at IS DISTINCT FROM OLD.delivery_lease_expires_at
        OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
        OR NEW.provider_message_id IS DISTINCT FROM OLD.provider_message_id
        OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
        OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
        OR NEW.failed_at IS DISTINCT FROM OLD.failed_at
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
    ) THEN
        RAISE EXCEPTION 'notification delivery fields are immutable for recipients';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00007_notification_delivery is an irreversible clean-cutover migration';
END $$;
