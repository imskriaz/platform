-- +migrate Up
-- Managed drivers keep bounded private runtime state in channel_meta. Every
-- state key names its exact driver (`state.<driver_key>.<name>`), so state can
-- never be read or reused by a replacement driver.

CREATE FUNCTION managed_channel_state_key_matches_driver(
    candidate_key TEXT,
    candidate_driver_key TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT candidate_key LIKE 'state.%'
       AND LEFT(
           candidate_key,
           LENGTH('state.' || candidate_driver_key || '.')
       ) = 'state.' || candidate_driver_key || '.'
       AND LENGTH(candidate_key)
           > LENGTH('state.' || candidate_driver_key || '.')
$$;

ALTER TABLE channel_meta
    ADD CONSTRAINT channel_meta_managed_state_size_check CHECK (
        meta_key NOT LIKE 'state.%'
        OR (
            OCTET_LENGTH(meta_key)
            + OCTET_LENGTH(COALESCE(value_text, ''))
            + OCTET_LENGTH(COALESCE(value_integer::TEXT, ''))
            + OCTET_LENGTH(COALESCE(value_decimal::TEXT, ''))
            + OCTET_LENGTH(COALESCE(value_boolean::TEXT, ''))
            + OCTET_LENGTH(COALESCE(value_timestamp::TEXT, ''))
            + OCTET_LENGTH(COALESCE(value_json::TEXT, ''))
        ) <= 65536
    );

CREATE FUNCTION enforce_managed_channel_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    channel_driver_key TEXT;
    existing_rows BIGINT;
    existing_bytes BIGINT;
    new_bytes BIGINT;
    replaced_id BIGINT;
BEGIN
    IF NEW.meta_key NOT LIKE 'state.%' THEN
        RETURN NEW;
    END IF;

    SELECT channel.driver_key
    INTO channel_driver_key
    FROM channels AS channel
    WHERE channel.id = NEW.channel_id;

    IF channel_driver_key IS NULL
       OR NOT managed_channel_state_key_matches_driver(
           NEW.meta_key,
           channel_driver_key
       ) THEN
        RAISE EXCEPTION 'managed channel state key must match its exact driver';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('managed-channel-state:' || NEW.channel_id::TEXT, 0)
    );
    IF TG_OP = 'UPDATE' THEN
        replaced_id := OLD.id;
    END IF;

    SELECT COUNT(*), COALESCE(SUM(
        OCTET_LENGTH(meta_key)
        + OCTET_LENGTH(COALESCE(value_text, ''))
        + OCTET_LENGTH(COALESCE(value_integer::TEXT, ''))
        + OCTET_LENGTH(COALESCE(value_decimal::TEXT, ''))
        + OCTET_LENGTH(COALESCE(value_boolean::TEXT, ''))
        + OCTET_LENGTH(COALESCE(value_timestamp::TEXT, ''))
        + OCTET_LENGTH(COALESCE(value_json::TEXT, ''))
        + 32
    ), 0)
    INTO existing_rows, existing_bytes
    FROM channel_meta
    WHERE channel_id = NEW.channel_id
      AND meta_key LIKE 'state.%'
      AND (replaced_id IS NULL OR id <> replaced_id);

    new_bytes := OCTET_LENGTH(NEW.meta_key)
        + OCTET_LENGTH(COALESCE(NEW.value_text, ''))
        + OCTET_LENGTH(COALESCE(NEW.value_integer::TEXT, ''))
        + OCTET_LENGTH(COALESCE(NEW.value_decimal::TEXT, ''))
        + OCTET_LENGTH(COALESCE(NEW.value_boolean::TEXT, ''))
        + OCTET_LENGTH(COALESCE(NEW.value_timestamp::TEXT, ''))
        + OCTET_LENGTH(COALESCE(NEW.value_json::TEXT, ''))
        + 32;

    IF existing_rows >= 2048 OR existing_bytes + new_bytes > 8388608 THEN
        RAISE EXCEPTION 'managed channel state quota exceeded';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER channel_meta_managed_state_guard
    BEFORE INSERT OR UPDATE ON channel_meta
    FOR EACH ROW EXECUTE FUNCTION enforce_managed_channel_state();

-- This internal resolver is independent of request GUCs so database triggers,
-- seeds, and delivery state all enforce the same nearest-channel identity.
CREATE FUNCTION notification_channel_is_effective_for_network(
    target_network_id BIGINT,
    candidate_channel_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    WITH candidate AS (
        SELECT channel.id, channel.channel_key, channel.channel_type
        FROM channels AS channel
        WHERE channel.id = candidate_channel_id
          AND channel.site_id IS NULL
    ), effective AS (
        SELECT channel.id
        FROM candidate
        JOIN channels AS channel
          ON channel.channel_key = candidate.channel_key
         AND channel.channel_type = candidate.channel_type
        LEFT JOIN network_ancestor_chain_raw(target_network_id) AS ancestor
          ON ancestor.network_id = channel.network_id
        WHERE channel.site_id IS NULL
          AND (
              (target_network_id IS NULL AND channel.network_id IS NULL)
              OR (
                  target_network_id IS NOT NULL
                  AND (channel.network_id IS NULL OR ancestor.network_id IS NOT NULL)
              )
          )
        ORDER BY ancestor.distance_from_candidate NULLS LAST, channel.id
        LIMIT 1
    )
    SELECT candidate_channel_id = (SELECT effective.id FROM effective)
$$;

-- Managed package state derives its target exclusively from the transaction
-- context and remains inaccessible outside notification delivery.
CREATE FUNCTION app_notification_channel_is_effective(candidate_channel_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT app_is_notification_delivery()
       AND notification_channel_is_effective_for_network(
           CASE
               WHEN NULLIF(current_setting('app.network_id', TRUE), '')
                   ~ '^[1-9][0-9]*$'
               THEN NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT
               ELSE NULL
           END,
           candidate_channel_id
       )
$$;

CREATE FUNCTION app_managed_channel_state_access(
    candidate_channel_id BIGINT,
    candidate_key TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT app_notification_channel_is_effective(channel.id)
       AND managed_channel_state_key_matches_driver(
           candidate_key,
           channel.driver_key
       )
       AND (
           SPLIT_PART(channel.driver_key, '.', 1) = 'core'
           OR effective_network_package_status(
               CASE
                   WHEN NULLIF(current_setting('app.network_id', TRUE), '')
                       ~ '^[1-9][0-9]*$'
                   THEN NULLIF(current_setting('app.network_id', TRUE), '')::BIGINT
                   ELSE NULL
               END,
               SPLIT_PART(channel.driver_key, '.', 1),
               'module'
           ) = 'enabled'
       )
    FROM channels AS channel
    WHERE channel.id = candidate_channel_id
      AND channel.site_id IS NULL
$$;

CREATE FUNCTION app_managed_channel_has_state(candidate_channel_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT app_notification_channel_is_effective(channel.id)
       AND EXISTS (
           SELECT 1
           FROM channel_meta AS meta
           WHERE meta.channel_id = channel.id
             AND managed_channel_state_key_matches_driver(
                 meta.meta_key,
                 channel.driver_key
             )
       )
    FROM channels AS channel
    WHERE channel.id = candidate_channel_id
      AND channel.site_id IS NULL
$$;

CREATE POLICY channel_meta_managed_delivery_insert
ON channel_meta FOR INSERT
    WITH CHECK (
        app_is_notification_delivery()
        AND app_managed_channel_state_access(channel_id, meta_key)
    );

CREATE POLICY channel_meta_managed_delivery_update
ON channel_meta FOR UPDATE
    USING (
        app_is_notification_delivery()
        AND app_managed_channel_state_access(channel_id, meta_key)
    )
    WITH CHECK (
        app_is_notification_delivery()
        AND app_managed_channel_state_access(channel_id, meta_key)
    );

CREATE POLICY channel_meta_managed_delivery_delete
ON channel_meta FOR DELETE
    USING (
        app_is_notification_delivery()
        AND app_managed_channel_state_access(channel_id, meta_key)
    );

CREATE POLICY channels_managed_delivery_disable
ON channels FOR UPDATE
    USING (
        app_is_notification_delivery()
        AND app_managed_channel_has_state(id)
    )
    WITH CHECK (
        app_is_notification_delivery()
        AND status = 'disabled'
        AND app_managed_channel_has_state(id)
    );

CREATE FUNCTION protect_managed_channel_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.driver_key IS DISTINCT FROM OLD.driver_key
       AND EXISTS (
           SELECT 1
           FROM channel_meta AS meta
           WHERE meta.channel_id = OLD.id
             AND meta.meta_key LIKE 'state.%'
       ) THEN
        RAISE EXCEPTION 'managed channel state must be cleared before replacing its driver';
    END IF;

    IF app_is_notification_delivery() AND (
        NOT app_managed_channel_has_state(OLD.id)
        OR NEW.status <> 'disabled'
        OR NEW.id IS DISTINCT FROM OLD.id
        OR NEW.network_id IS DISTINCT FROM OLD.network_id
        OR NEW.site_id IS DISTINCT FROM OLD.site_id
        OR NEW.channel_key IS DISTINCT FROM OLD.channel_key
        OR NEW.channel_type IS DISTINCT FROM OLD.channel_type
        OR NEW.driver_key IS DISTINCT FROM OLD.driver_key
        OR NEW.name IS DISTINCT FROM OLD.name
        OR NEW.sender_identity IS DISTINCT FROM OLD.sender_identity
        OR NEW.priority IS DISTINCT FROM OLD.priority
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
    ) THEN
        RAISE EXCEPTION 'notification delivery may only disable its exact managed channel';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER channels_managed_delivery_guard
    BEFORE UPDATE ON channels
    FOR EACH ROW EXECUTE FUNCTION protect_managed_channel_update();

REVOKE ALL ON FUNCTION managed_channel_state_key_matches_driver(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_managed_channel_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION notification_channel_is_effective_for_network(BIGINT, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_notification_channel_is_effective(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_managed_channel_state_access(BIGINT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_managed_channel_has_state(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION protect_managed_channel_update() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION managed_channel_state_key_matches_driver(TEXT, TEXT) TO app_runtime;
GRANT EXECUTE ON FUNCTION app_notification_channel_is_effective(BIGINT) TO app_runtime;
GRANT EXECUTE ON FUNCTION app_managed_channel_state_access(BIGINT, TEXT) TO app_runtime;
GRANT EXECUTE ON FUNCTION app_managed_channel_has_state(BIGINT) TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00016_managed_channel_state is an irreversible security boundary';
END $$;
