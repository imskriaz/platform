-- +migrate Up
-- Extension changes are rare global cache hints because inherited activation
-- and installation span Networks. No identity, content or capabilities leave
-- the authenticated transport. Identical notifications coalesce per commit.
CREATE FUNCTION announce_extension_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', '{"topic":"extensions"}');
  RETURN NULL;
END;
$$;
CREATE TRIGGER plugins_catalog_live AFTER INSERT OR UPDATE OR DELETE ON plugins FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER themes_catalog_live AFTER INSERT OR UPDATE OR DELETE ON themes FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER languages_catalog_live AFTER INSERT OR UPDATE OR DELETE ON languages FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER plugin_release_live AFTER INSERT OR UPDATE OR DELETE ON plugin_installation_releases FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER theme_release_live AFTER INSERT OR UPDATE OR DELETE ON theme_installation_releases FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER language_release_live AFTER INSERT OR UPDATE OR DELETE ON language_installation_releases FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER plugin_installation_live AFTER INSERT OR UPDATE OR DELETE ON plugin_installations FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER theme_installation_live AFTER INSERT OR UPDATE OR DELETE ON theme_installations FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();
CREATE TRIGGER language_installation_live AFTER INSERT OR UPDATE OR DELETE ON language_installations FOR EACH STATEMENT EXECUTE FUNCTION announce_extension_change();

CREATE FUNCTION announce_site_content_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', TG_ARGV[0], 'networkId', OLD.network_id::TEXT, 'siteId', OLD.site_id::TEXT)::TEXT);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', TG_ARGV[0], 'networkId', NEW.network_id::TEXT, 'siteId', NEW.site_id::TEXT)::TEXT);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER site_presentation_live AFTER INSERT OR UPDATE OR DELETE ON site_presentation FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_navigation_live AFTER INSERT OR UPDATE OR DELETE ON site_navigation_placement FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_widgets_live AFTER INSERT OR UPDATE OR DELETE ON site_widget_placement FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_settings_live AFTER INSERT OR UPDATE OR DELETE ON setting FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
CREATE TRIGGER site_behavior_live AFTER INSERT OR UPDATE OR DELETE ON site_behavior_settings FOR EACH ROW EXECUTE FUNCTION announce_site_content_change('presentation');
-- Resolve source ownership against connected consumers in one bounded host
-- lookup; never enumerate every descendant or distribution recipient here.
CREATE FUNCTION announce_content_source_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  source_site_id BIGINT;
  source_post_id BIGINT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_TABLE_NAME = 'sites' THEN source_site_id := OLD.id; ELSE source_site_id := OLD.site_id; END IF;
    IF TG_TABLE_NAME = 'post' THEN source_post_id := OLD.id;
    ELSIF TG_TABLE_NAME = 'page_block' THEN source_post_id := OLD.post_id;
    ELSE source_post_id := NULL; END IF;
    PERFORM pg_notify('platform_live', json_build_object('topic', 'content-source', 'networkId', OLD.network_id::TEXT,
      'siteId', source_site_id::TEXT, 'postId', source_post_id::TEXT)::TEXT);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF TG_TABLE_NAME = 'sites' THEN source_site_id := NEW.id; ELSE source_site_id := NEW.site_id; END IF;
    IF TG_TABLE_NAME = 'post' THEN source_post_id := NEW.id;
    ELSIF TG_TABLE_NAME = 'page_block' THEN source_post_id := NEW.post_id;
    ELSE source_post_id := NULL; END IF;
    PERFORM pg_notify('platform_live', json_build_object('topic', 'content-source', 'networkId', NEW.network_id::TEXT,
      'siteId', source_site_id::TEXT, 'postId', source_post_id::TEXT)::TEXT);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER post_content_live AFTER INSERT OR UPDATE OR DELETE ON post FOR EACH ROW EXECUTE FUNCTION announce_content_source_change();
CREATE TRIGGER post_blocks_live AFTER INSERT OR UPDATE OR DELETE ON page_block FOR EACH ROW EXECUTE FUNCTION announce_content_source_change();
CREATE TRIGGER site_content_source_live AFTER UPDATE OF status, network_id OR DELETE ON sites FOR EACH ROW EXECUTE FUNCTION announce_content_source_change();
-- Topology and parent status can change every inherited authority. This rare,
-- coalesced signal forces fresh authorization and canonical HTTP resync rather
-- than enumerating descendants or keeping a second hierarchy in the transport.
CREATE FUNCTION announce_live_topology_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('platform_live', '{"topic":"topology"}');
  RETURN NULL;
END;
$$;
CREATE TRIGGER network_topology_live AFTER UPDATE OF parent_network_id, status OR DELETE ON networks FOR EACH STATEMENT EXECUTE FUNCTION announce_live_topology_change();
CREATE FUNCTION announce_distribution_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', 'content', 'networkId', OLD.network_id::TEXT, 'siteId', OLD.target_site_id::TEXT)::TEXT);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM pg_notify('platform_live', json_build_object('topic', 'content', 'networkId', NEW.network_id::TEXT, 'siteId', NEW.target_site_id::TEXT)::TEXT);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER post_distribution_live AFTER INSERT OR UPDATE OR DELETE ON post_distribution FOR EACH ROW EXECUTE FUNCTION announce_distribution_change();

-- +migrate Down
DROP TRIGGER post_distribution_live ON post_distribution;
DROP FUNCTION announce_distribution_change();
DROP TRIGGER network_topology_live ON networks;
DROP FUNCTION announce_live_topology_change();
DROP TRIGGER site_content_source_live ON sites;
DROP TRIGGER post_blocks_live ON page_block;
DROP TRIGGER post_content_live ON post;
DROP FUNCTION announce_content_source_change();
DROP TRIGGER site_behavior_live ON site_behavior_settings;
DROP TRIGGER site_settings_live ON setting;
DROP TRIGGER site_widgets_live ON site_widget_placement;
DROP TRIGGER site_navigation_live ON site_navigation_placement;
DROP TRIGGER site_presentation_live ON site_presentation;
DROP FUNCTION announce_site_content_change();
DROP TRIGGER language_installation_live ON language_installations;
DROP TRIGGER theme_installation_live ON theme_installations;
DROP TRIGGER plugin_installation_live ON plugin_installations;
DROP TRIGGER language_release_live ON language_installation_releases;
DROP TRIGGER theme_release_live ON theme_installation_releases;
DROP TRIGGER plugin_release_live ON plugin_installation_releases;
DROP TRIGGER languages_catalog_live ON languages;
DROP TRIGGER themes_catalog_live ON themes;
DROP TRIGGER plugins_catalog_live ON plugins;
DROP FUNCTION announce_extension_change();
