-- +migrate Up
-- Like lock_active_site, these scoped read locks do not grant UPDATE authority.
CREATE FUNCTION lock_published_form(target_network_id BIGINT, target_site_id BIGINT, target_form_id BIGINT)
RETURNS BOOLEAN LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE locked_id BIGINT;
BEGIN
  IF target_form_id IS NULL OR target_form_id <= 0 OR target_network_id IS NULL OR target_site_id IS NULL
     OR public.app_network_matches(target_network_id) IS NOT TRUE OR public.app_site_matches(target_site_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'published Form lock is not authorized' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT form.id INTO locked_id FROM public.form
  WHERE form.id = target_form_id AND form.network_id = target_network_id AND form.site_id = target_site_id AND form.status = 'published'
  FOR SHARE OF form;
  RETURN locked_id IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION lock_published_form(BIGINT, BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_published_form(BIGINT, BIGINT, BIGINT) TO app_runtime;

CREATE FUNCTION lock_site_field_schema(target_root_id BIGINT, target_context_key TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE locked_id BIGINT;
BEGIN
  IF target_root_id IS NULL OR target_root_id <= 0 OR target_context_key IS NULL OR length(target_context_key) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'invalid Site field schema lock target' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT root.id INTO locked_id FROM public.field_groups AS root
  WHERE root.id = target_root_id AND root.parent_group_id IS NULL AND root.context_key = target_context_key
    AND root.network_id IS NOT NULL AND root.site_id IS NOT NULL AND root.status = 'active'
    AND public.app_network_matches(root.network_id) AND public.app_site_matches(root.site_id)
  FOR SHARE OF root;
  RETURN locked_id IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION lock_site_field_schema(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_site_field_schema(BIGINT, TEXT) TO app_runtime;

-- +migrate Down
DROP FUNCTION lock_site_field_schema(BIGINT, TEXT);
DROP FUNCTION lock_published_form(BIGINT, BIGINT, BIGINT);
