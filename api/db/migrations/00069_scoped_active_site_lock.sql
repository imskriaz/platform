-- +migrate Up
-- Row locking requires UPDATE RLS even when no mutation is requested. Expose
-- only a scoped boolean lock primitive; keep all UPDATE policies unchanged.
CREATE FUNCTION lock_active_site(target_network_id BIGINT, target_site_id BIGINT)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
    locked_network_id BIGINT;
    locked_site_id BIGINT;
BEGIN
    IF target_network_id IS NULL OR target_site_id IS NULL
       OR target_network_id <= 0 OR target_site_id <= 0 THEN
        RAISE EXCEPTION 'invalid active Site lock target' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- No Platform bypass: the host must pin the exact trusted tenant first.
    IF public.app_network_matches(target_network_id) IS NOT TRUE
       OR public.app_site_matches(target_site_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'active Site lock is not authorized' USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT network.id INTO locked_network_id FROM public.networks AS network
    WHERE network.id = target_network_id AND network.status = 'active'
    FOR SHARE OF network;
    IF locked_network_id IS NULL THEN RETURN FALSE; END IF;
    SELECT site.id INTO locked_site_id FROM public.sites AS site
    WHERE site.id = target_site_id AND site.network_id = target_network_id
      AND site.status IN ('public', 'private')
    FOR SHARE OF site;
    RETURN locked_site_id IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION lock_active_site(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_active_site(BIGINT, BIGINT) TO app_runtime;

-- +migrate Down
DROP FUNCTION lock_active_site(BIGINT, BIGINT);
