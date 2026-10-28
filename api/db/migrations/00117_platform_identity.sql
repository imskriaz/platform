-- +migrate Up
-- The setting stores identity; the current canonical address remains on Sites.
CREATE FUNCTION validate_platform_site_identity() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    IF TG_OP='DELETE' THEN
        IF OLD.network_id IS NULL AND OLD.site_id IS NULL AND OLD.setting_key='core.platform_site_id' THEN
            RAISE EXCEPTION 'the Platform Site must be configured';
        END IF;
        RETURN OLD;
    END IF;
    IF TG_OP='UPDATE' AND OLD.network_id IS NULL AND OLD.site_id IS NULL
       AND OLD.setting_key='core.platform_site_id'
       AND (NEW.network_id IS NOT NULL OR NEW.site_id IS NOT NULL OR NEW.setting_key<>OLD.setting_key) THEN
        RAISE EXCEPTION 'the Platform Site must be configured';
    END IF;
    IF NEW.setting_key='core.platform_site_id' THEN
        IF NEW.network_id IS NOT NULL OR NEW.site_id IS NOT NULL OR NEW.value_kind<>'integer'
           OR NOT EXISTS(SELECT 1 FROM public.sites s JOIN public.networks n ON n.id=s.network_id
               WHERE s.id=NEW.value_integer AND s.is_primary AND s.status IN ('public','private')
                 AND n.status='active' AND public.site_url_path_prefix(s.url)='/') THEN
            RAISE EXCEPTION 'select an active primary root Site for the Platform';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER setting_platform_site_identity BEFORE INSERT OR UPDATE OR DELETE ON setting
FOR EACH ROW EXECUTE FUNCTION validate_platform_site_identity();
CREATE POLICY setting_platform_identity_read ON setting FOR SELECT
USING (network_id IS NULL AND site_id IS NULL AND setting_key='core.platform_site_id');

CREATE FUNCTION protect_platform_site_identity() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE selected_site BIGINT;
BEGIN
    SELECT value_integer INTO selected_site FROM public.setting
      WHERE network_id IS NULL AND site_id IS NULL AND setting_key='core.platform_site_id';
    IF TG_TABLE_NAME='sites' AND OLD.id=selected_site THEN
        IF TG_OP='DELETE' THEN RAISE EXCEPTION 'select another Platform Site before deletion'; END IF;
        IF NOT NEW.is_primary OR NEW.status NOT IN ('public','private')
           OR public.site_url_path_prefix(NEW.url)<>'/' THEN
            RAISE EXCEPTION 'the selected Platform Site must remain available at a root address';
        END IF;
    ELSIF TG_TABLE_NAME='networks' AND EXISTS(SELECT 1 FROM public.sites WHERE id=selected_site AND network_id=OLD.id) THEN
        IF TG_OP='DELETE' THEN RAISE EXCEPTION 'select another Platform Site before deletion'; END IF;
        IF NEW.status<>'active' THEN RAISE EXCEPTION 'the selected Platform Network must remain active'; END IF;
    END IF;
    RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION protect_platform_site_identity() FROM PUBLIC;
CREATE TRIGGER sites_platform_identity BEFORE UPDATE OR DELETE ON sites
FOR EACH ROW EXECUTE FUNCTION protect_platform_site_identity();
CREATE TRIGGER networks_platform_identity BEFORE UPDATE OR DELETE ON networks
FOR EACH ROW EXECUTE FUNCTION protect_platform_site_identity();

CREATE VIEW platform_site_configuration WITH (security_barrier=TRUE) AS
SELECT s.id::TEXT AS site_id,s.network_id::TEXT AS network_id,s.url,
       md5(c.id::TEXT || ':' || c.updated_at::TEXT || ':' || s.url) AS revision
FROM setting c JOIN sites s ON s.id=c.value_integer JOIN networks n ON n.id=s.network_id
WHERE c.network_id IS NULL AND c.site_id IS NULL AND c.setting_key='core.platform_site_id'
  AND c.value_kind='integer' AND s.is_primary AND s.status IN ('public','private')
  AND n.status='active' AND site_url_path_prefix(s.url)='/';
REVOKE ALL ON platform_site_configuration FROM PUBLIC;
GRANT SELECT ON platform_site_configuration TO app_runtime;

-- +migrate Down
DROP VIEW platform_site_configuration;
DROP TRIGGER networks_platform_identity ON networks;
DROP TRIGGER sites_platform_identity ON sites;
DROP TRIGGER setting_platform_site_identity ON setting;
DROP POLICY setting_platform_identity_read ON setting;
DROP FUNCTION protect_platform_site_identity();
DROP FUNCTION validate_platform_site_identity();
DELETE FROM setting WHERE network_id IS NULL AND site_id IS NULL AND setting_key='core.platform_site_id';
