-- +migrate Up
-- Opaque source identity binds delivery revocation to its owning transaction.
CREATE TABLE notification_source (
    notification_id BIGINT PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    owner_key TEXT NOT NULL CHECK (owner_key ~ '^[a-z][a-z0-9-]{0,63}$'),
    resource_id TEXT NOT NULL CHECK (resource_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
    event_id TEXT NOT NULL CHECK (event_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$')
);
CREATE INDEX notification_source_event_idx ON notification_source(network_id,site_id,owner_key,resource_id,event_id);
ALTER TABLE notification_source ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_source FORCE ROW LEVEL SECURITY;
CREATE POLICY notification_source_read ON notification_source FOR SELECT USING (app_is_notification_delivery() AND app_network_matches(network_id));
CREATE POLICY notification_source_insert ON notification_source FOR INSERT WITH CHECK (
    app_is_notification_delivery() AND app_network_matches(network_id)
    AND EXISTS (SELECT 1 FROM notifications WHERE id=notification_id AND notifications.network_id=notification_source.network_id AND notifications.site_id=notification_source.site_id)
);
REVOKE ALL ON notification_source FROM PUBLIC,app_runtime;
GRANT SELECT,INSERT ON notification_source TO app_runtime;

-- Old encrypted Forms messages cannot reconstruct an authoritative source.
-- Retain audit headers and fail unsent work closed at this clean cutover.
DO $$
DECLARE old_delivery TEXT := current_setting('app.notification_delivery',true);
BEGIN
    PERFORM set_config('app.notification_delivery','true',true);
    WITH retired AS (
      UPDATE notifications SET delivery_status='failed',failed_at=clock_timestamp(),sent_at=NULL,delivered_at=NULL,
        next_attempt_at=NULL,last_attempt_at=COALESCE(last_attempt_at,clock_timestamp()),attempt_count=GREATEST(attempt_count,1),
        delivery_lease_token=NULL,delivery_lease_expires_at=NULL
      WHERE notification_type IN ('forms.submission','forms.webhook') AND delivery_status IN ('pending','sending')
      RETURNING id,network_id
    )
    DELETE FROM notification_meta AS meta USING retired
      WHERE meta.notification_id=retired.id AND meta.network_id=retired.network_id AND meta.meta_key='delivery_payload';
    PERFORM set_config('app.notification_delivery',COALESCE(old_delivery,''),true);
END;
$$;

CREATE FUNCTION revoke_form_notification_source() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public SET row_security=off AS $$
DECLARE old_delivery TEXT := current_setting('app.notification_delivery',true);
BEGIN
    PERFORM set_config('app.notification_delivery','true',true);
    WITH revoked AS (
      UPDATE public.notifications AS delivery SET delivery_status='failed',failed_at=clock_timestamp(),
        sent_at=NULL,delivered_at=NULL,next_attempt_at=NULL,
        last_attempt_at=COALESCE(last_attempt_at,clock_timestamp()),attempt_count=GREATEST(attempt_count,1),
        delivery_lease_token=NULL,delivery_lease_expires_at=NULL
      FROM public.notification_source AS source
      WHERE source.network_id=NEW.network_id AND source.site_id=NEW.site_id AND source.owner_key='forms'
        AND source.resource_id=NEW.form_id::TEXT AND source.event_id=NEW.submission_key::TEXT
        AND delivery.id=source.notification_id AND delivery.network_id=source.network_id AND delivery.site_id=source.site_id
        AND delivery.delivery_status IN ('pending','sending')
      RETURNING delivery.id,delivery.network_id
    )
    DELETE FROM public.notification_meta AS meta USING public.notification_source AS source
      WHERE source.network_id=NEW.network_id AND source.site_id=NEW.site_id AND source.owner_key='forms'
        AND source.resource_id=NEW.form_id::TEXT AND source.event_id=NEW.submission_key::TEXT
        AND meta.notification_id=source.notification_id AND meta.network_id=source.network_id AND meta.meta_key='delivery_payload';
    PERFORM set_config('app.notification_delivery',COALESCE(old_delivery,''),true);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION revoke_form_notification_source() FROM PUBLIC,app_runtime;
CREATE TRIGGER form_submission_delivery_redaction AFTER UPDATE OF state ON form_submission_lifecycle
    FOR EACH ROW WHEN (NEW.state='redacted' AND OLD.state<>'redacted') EXECUTE FUNCTION revoke_form_notification_source();
CREATE TRIGGER form_submission_delivery_redacted_insert AFTER INSERT ON form_submission_lifecycle
    FOR EACH ROW WHEN (NEW.state='redacted') EXECUTE FUNCTION revoke_form_notification_source();

-- Disable is durable even if re-enable happens before the next worker poll.
CREATE FUNCTION revoke_disabled_form_deliveries() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public SET row_security=off AS $$
DECLARE old_delivery TEXT := current_setting('app.notification_delivery',true);
BEGIN
    IF NEW.status<>'disabled' THEN RETURN NEW; END IF;
    PERFORM set_config('app.notification_delivery','true',true);
    WITH revoked AS (
      UPDATE public.notifications AS delivery SET delivery_status='failed',failed_at=clock_timestamp(),
        sent_at=NULL,delivered_at=NULL,next_attempt_at=NULL,
        last_attempt_at=COALESCE(last_attempt_at,clock_timestamp()),attempt_count=GREATEST(attempt_count,1),
        delivery_lease_token=NULL,delivery_lease_expires_at=NULL
      FROM public.notification_source AS source
      WHERE source.owner_key='forms' AND delivery.id=source.notification_id
        AND delivery.network_id=source.network_id AND delivery.site_id=source.site_id
        AND delivery.delivery_status IN ('pending','sending')
        AND (NEW.network_id IS NULL OR EXISTS (SELECT 1 FROM public.network_ancestor_chain_raw(source.network_id) AS ancestor WHERE ancestor.network_id=NEW.network_id))
        AND (NEW.site_id IS NULL OR source.site_id=NEW.site_id)
        AND ((NEW.plugin_key='forms' AND COALESCE(
          (SELECT directive.status FROM public.plugins AS directive WHERE directive.plugin_key='forms' AND directive.network_id=source.network_id AND directive.site_id=source.site_id),
          public.effective_network_plugin_status(source.network_id,'forms')) IS DISTINCT FROM 'enabled')
          OR (delivery.driver_owner=NEW.plugin_key AND public.effective_network_plugin_status(source.network_id,NEW.plugin_key) IS DISTINCT FROM 'enabled'))
      RETURNING delivery.id,delivery.network_id
    )
    DELETE FROM public.notification_meta AS meta USING revoked
      WHERE meta.notification_id=revoked.id AND meta.network_id=revoked.network_id AND meta.meta_key='delivery_payload';
    PERFORM set_config('app.notification_delivery',COALESCE(old_delivery,''),true);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION revoke_disabled_form_deliveries() FROM PUBLIC,app_runtime;
CREATE TRIGGER form_delivery_plugin_disabled AFTER INSERT OR UPDATE OF status ON plugins
    FOR EACH ROW WHEN (NEW.status='disabled') EXECUTE FUNCTION revoke_disabled_form_deliveries();

-- All owning draft deletions share the owner mutex before this fresh snapshot.
CREATE FUNCTION purge_deleted_form_draft_attachments() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public SET row_security=off AS $$
BEGIN
    UPDATE public.form_attachment AS attachment SET state='purging'
    WHERE attachment.network_id=OLD.network_id AND attachment.site_id=OLD.site_id AND attachment.form_id=OLD.form_id
      AND attachment.owner_user_id=OLD.owner_user_id AND attachment.state IN ('staged','ready')
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(OLD.draft_answers) AS answer
        WHERE answer->>'field_key'=attachment.field_key AND answer->'occurrence_path'=to_jsonb(attachment.occurrence_path::TEXT[])
          AND answer->'value'=jsonb_build_array(attachment.id::TEXT))
      AND NOT EXISTS (SELECT 1 FROM public.form_draft AS remaining WHERE remaining.network_id=OLD.network_id
        AND remaining.site_id=OLD.site_id AND remaining.form_id=OLD.form_id AND remaining.owner_user_id=OLD.owner_user_id
        AND remaining.expires_at>clock_timestamp() AND remaining.draft_answers @> jsonb_build_array(jsonb_build_object(
          'field_key',attachment.field_key,'occurrence_path',to_jsonb(attachment.occurrence_path::TEXT[]),'value',jsonb_build_array(attachment.id::TEXT))));
    RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION purge_deleted_form_draft_attachments() FROM PUBLIC,app_runtime;
CREATE TRIGGER form_draft_attachment_cleanup AFTER DELETE ON form_draft
    FOR EACH ROW EXECUTE FUNCTION purge_deleted_form_draft_attachments();

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00115_form_delivery_sources is an irreversible private delivery revocation migration'; END $$;
