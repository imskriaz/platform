-- +migrate Up
CREATE POLICY form_draft_admin_delete ON form_draft FOR DELETE
    USING (app_network_matches(network_id) AND app_site_matches(site_id)
        AND (app_is_platform_admin() OR app_is_network_admin() OR app_is_site_admin()));

-- +migrate Down
DROP POLICY form_draft_admin_delete ON form_draft;
