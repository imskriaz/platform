-- +migrate Up
-- Site-owned design values are stored as typed settings. A primary Site's
-- values are the Network defaults; other Sites may store per-field overrides.
-- A NULL override removes the Site value and restores the primary Site value.

CREATE FUNCTION effective_site_design_system(p_network_id BIGINT, p_site_id BIGINT)
RETURNS JSONB
LANGUAGE SQL
STABLE
AS $$
WITH primary_site AS (
    SELECT id, icon_asset_id FROM sites WHERE network_id = p_network_id AND is_primary = TRUE
), defaults(value) AS (
    SELECT '{
      "primary_color": "#102E4A", "secondary_color": "#EF7B22", "accent_color": "#0D9488",
      "background_color": "#F8FAFC", "surface_color": "#FFFFFF", "text_color": "#0F172A",
      "muted_text_color": "#475569", "border_color": "#CBD5E1", "link_color": "#0D9488",
      "focus_color": "#0D9488", "success_color": "#16A34A", "warning_color": "#D97706", "danger_color": "#DC2626",
      "body_font": "system", "heading_font": "system", "base_font_size": 16, "heading_scale": 1.25,
      "body_line_height": 1.5, "heading_weight": 700, "letter_spacing": 0, "spacing_scale": 1,
      "page_gutter": 24, "section_gap": 32, "component_gap": 16, "card_padding": 24,
      "content_width": 1120, "wide_content_width": 1440, "header_height": 64, "navigation_width": 256,
      "control_radius": 8, "card_radius": 12, "border_width": 1, "shadow_preset": "subtle",
      "control_height": 48, "button_size": "md", "icon_size": 20, "input_density": "comfortable",
      "focus_ring_width": 2, "card_treatment": "bordered", "navigation_treatment": "plain",
      "field_treatment": "outline", "button_treatment": "solid", "motion_preset": "reduced",
      "transition_duration": 160
    }'::JSONB || JSONB_BUILD_OBJECT('logo_asset_id', (SELECT icon_asset_id::TEXT FROM primary_site))
), values_by_site AS (
    SELECT setting.site_id,
           JSONB_OBJECT_AGG(SUBSTRING(setting.setting_key FROM 8),
             CASE setting.value_kind
               WHEN 'text' THEN TO_JSONB(setting.value_text)
               WHEN 'integer' THEN TO_JSONB(setting.value_integer)
               WHEN 'decimal' THEN TO_JSONB(setting.value_decimal)
               ELSE 'null'::JSONB
             END) AS value
    FROM setting
    WHERE setting.network_id = p_network_id
      AND setting.site_id IN ((SELECT id FROM primary_site), p_site_id)
      AND setting.setting_key LIKE 'design.%'
      AND setting.value_kind IN ('text', 'integer', 'decimal')
    GROUP BY setting.site_id
)
SELECT defaults.value
       || COALESCE((SELECT value FROM values_by_site WHERE site_id = (SELECT id FROM primary_site)), '{}'::JSONB)
       || COALESCE((SELECT value FROM values_by_site WHERE site_id = p_site_id), '{}'::JSONB)
FROM defaults;
$$;

REVOKE ALL ON FUNCTION effective_site_design_system(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_site_design_system(BIGINT, BIGINT) TO app_runtime;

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
       effective_site_design_system(site.network_id, site.id) AS design_system
FROM sites AS site
JOIN networks AS network ON network.id = site.network_id
WHERE site.status IN ('public', 'private') AND network.status = 'active'
UNION ALL
SELECT site.url,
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
       effective_site_design_system(site.network_id, site.id) AS design_system
FROM site_meta AS alias
JOIN sites AS site ON site.id = alias.site_id AND site.network_id = alias.network_id
JOIN networks AS network ON network.id = site.network_id
WHERE LEFT(alias.meta_key, 10) = 'url_alias.' AND alias.value_kind = 'text'
  AND site.status IN ('public', 'private') AND network.status = 'active';

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00039_site_design_system is an irreversible settings contract cutover';
END $$;
