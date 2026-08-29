-- +migrate Up
-- Route addresses and Site identity are different facts. Aliases remain exact
-- route authorities while canonical_url identifies the owning Site for
-- authorization, cross-Site links, and Platform-Site classification.

CREATE OR REPLACE VIEW active_site_resolution
WITH (security_barrier = TRUE)
AS
SELECT site.url,
       site_url_origin(site.url) AS origin,
       site_url_path_prefix(site.url) AS path_prefix,
       site.network_id::TEXT AS network_id,
       site.id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       site.is_primary,
       site.status,
       effective_site_theme_key(site.network_id, site.id) AS theme_key,
       COALESCE((CASE WHEN site.icon_asset_id IS NULL THEN NULL ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content' END)::TEXT, '') AS icon_url,
       site.default_locale AS primary_locale,
       COALESCE((SELECT setting.value_boolean FROM setting WHERE setting.network_id = site.network_id AND setting.site_id = site.id AND setting.setting_key = 'browser_locale_fallback' AND setting.value_kind = 'boolean' LIMIT 1), FALSE) AS browser_locale_fallback,
       effective_site_design_system(site.network_id, site.id) AS design_system,
       site.url AS canonical_url
FROM sites AS site
JOIN networks AS network ON network.id = site.network_id
WHERE site.status IN ('public', 'private') AND network.status = 'active'
UNION ALL
SELECT alias.value_text::VARCHAR(2300) AS url,
       site_url_origin(alias.value_text) AS origin,
       site_url_path_prefix(alias.value_text) AS path_prefix,
       site.network_id::TEXT AS network_id,
       site.id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       site.is_primary,
       site.status,
       effective_site_theme_key(site.network_id, site.id) AS theme_key,
       COALESCE((CASE WHEN site.icon_asset_id IS NULL THEN NULL ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content' END)::TEXT, '') AS icon_url,
       site.default_locale AS primary_locale,
       COALESCE((SELECT setting.value_boolean FROM setting WHERE setting.network_id = site.network_id AND setting.site_id = site.id AND setting.setting_key = 'browser_locale_fallback' AND setting.value_kind = 'boolean' LIMIT 1), FALSE) AS browser_locale_fallback,
       effective_site_design_system(site.network_id, site.id) AS design_system,
       site.url AS canonical_url
FROM site_meta AS alias
JOIN sites AS site ON site.id = alias.site_id AND site.network_id = alias.network_id
JOIN networks AS network ON network.id = site.network_id
WHERE LEFT(alias.meta_key, 10) = 'url_alias.' AND alias.value_kind = 'text'
  AND site.status IN ('public', 'private') AND network.status = 'active';

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00051_site_canonical_resolution is an irreversible Site identity correctness cutover';
END $$;
