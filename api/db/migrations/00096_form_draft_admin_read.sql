-- +migrate Up
-- Capability-authorized Forms administration uses the exact resolved Site scope.
-- Resume continues to predicate the member owner and secret hash explicitly.
CREATE POLICY form_draft_admin_read ON form_draft FOR SELECT
    USING (app_network_matches(network_id) AND app_site_matches(site_id)
        AND (app_is_platform_admin() OR app_is_network_admin() OR app_is_site_admin()));
CREATE INDEX form_draft_form_updated_idx ON form_draft
    (network_id, site_id, form_id, updated_at DESC, id DESC);

-- +migrate Down
DROP INDEX form_draft_form_updated_idx;
DROP POLICY form_draft_admin_read ON form_draft;
