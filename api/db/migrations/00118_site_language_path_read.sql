-- +migrate Up
-- Public language choices use the saved Site directory, without settings write access.
CREATE POLICY setting_language_path_read ON setting FOR SELECT
USING (
  network_id IS NOT NULL AND site_id IS NOT NULL
  AND app_network_matches(network_id) AND app_site_matches(site_id)
  AND value_kind = 'text' AND LEFT(setting_key, 14) = 'language_path.'
  AND EXISTS (
    SELECT 1 FROM sites AS current_site
    JOIN networks AS current_network ON current_network.id = current_site.network_id
    WHERE current_site.network_id = setting.network_id AND current_site.id = setting.site_id
      AND current_site.status IN ('public', 'private') AND current_network.status = 'active'
  )
);

-- +migrate Down
DROP POLICY setting_language_path_read ON setting;
