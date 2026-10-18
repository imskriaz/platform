-- +migrate Up
-- Correct presentation tenant scope without rewriting applied migration 112.
DROP POLICY assets_presentation_read ON assets;
DROP POLICY setting_presentation_read ON setting;
-- Presentation reads expose only the exact Site tagline and same-Network
-- primary style defaults. Administration and all writes retain their policies.
CREATE POLICY setting_presentation_read ON setting FOR SELECT
USING (
  app_network_matches(network_id)
  AND EXISTS (
    SELECT 1 FROM sites AS current_site
    WHERE current_site.network_id = setting.network_id AND app_site_matches(current_site.id)
  )
  AND (
    (app_site_matches(site_id) AND setting_key = 'tagline' AND value_kind = 'text')
    OR (
      value_kind IN ('text', 'integer', 'decimal')
      AND setting_key IN (
        'design.logo_asset_id', 'design.primary_color', 'design.secondary_color', 'design.accent_color',
        'design.background_color', 'design.surface_color', 'design.text_color', 'design.muted_text_color',
        'design.border_color', 'design.link_color', 'design.focus_color', 'design.success_color',
        'design.warning_color', 'design.danger_color', 'design.body_font', 'design.heading_font',
        'design.base_font_size', 'design.heading_scale', 'design.body_line_height', 'design.heading_weight',
        'design.letter_spacing', 'design.spacing_scale', 'design.page_gutter', 'design.section_gap',
        'design.component_gap', 'design.card_padding', 'design.content_width', 'design.wide_content_width',
        'design.header_height', 'design.navigation_width', 'design.control_radius', 'design.card_radius',
        'design.border_width', 'design.shadow_preset', 'design.control_height', 'design.button_size',
        'design.icon_size', 'design.input_density', 'design.focus_ring_width', 'design.card_treatment',
        'design.navigation_treatment', 'design.field_treatment', 'design.button_treatment',
        'design.motion_preset', 'design.transition_duration'
      )
      AND EXISTS (
        SELECT 1 FROM sites AS primary_site
        WHERE primary_site.network_id = setting.network_id
          AND primary_site.id = setting.site_id AND primary_site.is_primary = TRUE
      )
    )
  )
);

-- The primary logo remains readable while a child previews clearing its local
-- override. The exception requires an existing Site and ready image content.
CREATE POLICY assets_presentation_read ON assets FOR SELECT
USING (
  app_network_matches(network_id)
  AND EXISTS (
    SELECT 1 FROM sites AS current_site
    WHERE current_site.network_id = assets.network_id AND app_site_matches(current_site.id)
  )
  AND status = 'active' AND storage_state = 'ready' AND mime_type LIKE 'image/%'
  AND EXISTS (
    SELECT 1 FROM sites AS primary_site
    WHERE primary_site.network_id = assets.network_id
      AND primary_site.id = assets.site_id AND primary_site.is_primary = TRUE
      AND assets.id::TEXT = effective_site_design_system(primary_site.network_id, primary_site.id) ->> 'logo_asset_id'
  )
);

-- +migrate Down
DROP POLICY assets_presentation_read ON assets;
DROP POLICY setting_presentation_read ON setting;
-- Presentation reads expose only the exact Site tagline and same-Network
-- primary style defaults. Administration and all writes retain their policies.
CREATE POLICY setting_presentation_read ON setting FOR SELECT
USING (
  app_network_matches(network_id)
  AND (
    (app_site_matches(site_id) AND setting_key = 'tagline' AND value_kind = 'text')
    OR (
      value_kind IN ('text', 'integer', 'decimal')
      AND setting_key IN (
        'design.logo_asset_id', 'design.primary_color', 'design.secondary_color', 'design.accent_color',
        'design.background_color', 'design.surface_color', 'design.text_color', 'design.muted_text_color',
        'design.border_color', 'design.link_color', 'design.focus_color', 'design.success_color',
        'design.warning_color', 'design.danger_color', 'design.body_font', 'design.heading_font',
        'design.base_font_size', 'design.heading_scale', 'design.body_line_height', 'design.heading_weight',
        'design.letter_spacing', 'design.spacing_scale', 'design.page_gutter', 'design.section_gap',
        'design.component_gap', 'design.card_padding', 'design.content_width', 'design.wide_content_width',
        'design.header_height', 'design.navigation_width', 'design.control_radius', 'design.card_radius',
        'design.border_width', 'design.shadow_preset', 'design.control_height', 'design.button_size',
        'design.icon_size', 'design.input_density', 'design.focus_ring_width', 'design.card_treatment',
        'design.navigation_treatment', 'design.field_treatment', 'design.button_treatment',
        'design.motion_preset', 'design.transition_duration'
      )
      AND EXISTS (
        SELECT 1 FROM sites AS primary_site
        WHERE primary_site.network_id = setting.network_id
          AND primary_site.id = setting.site_id AND primary_site.is_primary = TRUE
      )
    )
  )
);

-- A child Site may inherit exactly the primary Site's effective logo. Keep the
-- public content path tenant-bound and expose no other primary asset.
CREATE POLICY assets_presentation_read ON assets FOR SELECT
USING (
  app_network_matches(network_id)
  AND site_id = (SELECT id FROM sites WHERE network_id = assets.network_id AND is_primary = TRUE)
  AND id = NULLIF(effective_site_design_system(network_id, NULLIF(current_setting('app.site_id', TRUE), '')::BIGINT) ->> 'logo_asset_id', '')::BIGINT
);
