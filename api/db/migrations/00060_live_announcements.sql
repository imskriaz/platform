-- +migrate Up
-- Announcements are ephemeral, contain no record content, and are sent only
-- after commit. Canonical HTTP/RLS operations remain the resync authority.
CREATE FUNCTION announce_notification_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.visibility = 'inbox' THEN
    PERFORM pg_notify('platform_live', json_build_object(
      'topic', 'notifications', 'networkId', OLD.network_id::TEXT,
      'siteId', OLD.site_id::TEXT, 'userId', OLD.recipient_user_id::TEXT
    )::TEXT);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.visibility = 'inbox' THEN
    PERFORM pg_notify('platform_live', json_build_object(
      'topic', 'notifications', 'networkId', NEW.network_id::TEXT,
      'siteId', NEW.site_id::TEXT, 'userId', NEW.recipient_user_id::TEXT
    )::TEXT);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER notifications_live_change AFTER INSERT OR UPDATE OR DELETE ON notifications
  FOR EACH ROW EXECUTE FUNCTION announce_notification_change();

CREATE FUNCTION announce_session_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', json_build_object(
    'topic', 'authorization', 'userId', OLD.user_id::TEXT
  )::TEXT);
  RETURN NULL;
END;
$$;
CREATE TRIGGER user_session_live_change AFTER UPDATE OR DELETE ON user_session
  FOR EACH ROW EXECUTE FUNCTION announce_session_change();

CREATE FUNCTION announce_user_authorization_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.user_id IS NOT NULL THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', 'authorization', 'userId', OLD.user_id::TEXT)::TEXT);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.user_id IS NOT NULL THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', 'authorization', 'userId', NEW.user_id::TEXT)::TEXT);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER role_assignments_live_change AFTER INSERT OR UPDATE OR DELETE ON role_assignments
  FOR EACH ROW EXECUTE FUNCTION announce_user_authorization_change();
CREATE TRIGGER user_data_live_change AFTER INSERT OR UPDATE OR DELETE ON user_data
  FOR EACH ROW EXECUTE FUNCTION announce_user_authorization_change();

CREATE FUNCTION announce_user_status_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', json_build_object('topic', 'authorization', 'userId', OLD.id::TEXT)::TEXT);
  RETURN NULL;
END;
$$;
CREATE TRIGGER users_live_change AFTER UPDATE OF status, is_platform_admin ON users
  FOR EACH ROW EXECUTE FUNCTION announce_user_status_change();

CREATE FUNCTION announce_network_scope_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', json_build_object(
    'topic', 'scope', 'networkId', OLD.id::TEXT, 'siteId', NULL
  )::TEXT);
  RETURN NULL;
END;
$$;
CREATE TRIGGER networks_live_change AFTER UPDATE OF status ON networks
  FOR EACH ROW EXECUTE FUNCTION announce_network_scope_change();

CREATE FUNCTION announce_site_scope_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', json_build_object(
    'topic', 'scope', 'networkId', OLD.network_id::TEXT, 'siteId', OLD.id::TEXT
  )::TEXT);
  RETURN NULL;
END;
$$;
CREATE TRIGGER sites_live_change AFTER UPDATE OF status, url, network_id OR DELETE ON sites
  FOR EACH ROW EXECUTE FUNCTION announce_site_scope_change();

-- +migrate Down
DROP TRIGGER sites_live_change ON sites;
DROP FUNCTION announce_site_scope_change();
DROP TRIGGER networks_live_change ON networks;
DROP FUNCTION announce_network_scope_change();
DROP TRIGGER users_live_change ON users;
DROP FUNCTION announce_user_status_change();
DROP TRIGGER user_data_live_change ON user_data;
DROP TRIGGER role_assignments_live_change ON role_assignments;
DROP FUNCTION announce_user_authorization_change();
DROP TRIGGER user_session_live_change ON user_session;
DROP FUNCTION announce_session_change();
DROP TRIGGER notifications_live_change ON notifications;
DROP FUNCTION announce_notification_change();
