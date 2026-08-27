import type { SiteDesignSystem } from '@platform/api-client';

export const testSiteDesignSystem = Object.freeze({
  logo_asset_id: null,
  primary_color: '#102E4A', secondary_color: '#EF7B22', accent_color: '#0D9488',
  background_color: '#F8FAFC', surface_color: '#FFFFFF', text_color: '#0F172A',
  muted_text_color: '#475569', border_color: '#CBD5E1', link_color: '#0D9488',
  focus_color: '#0D9488', success_color: '#16A34A', warning_color: '#D97706', danger_color: '#DC2626',
  body_font: 'system', heading_font: 'system', base_font_size: 16, heading_scale: 1.25,
  body_line_height: 1.5, heading_weight: 700, letter_spacing: 0, spacing_scale: 1,
  page_gutter: 24, section_gap: 32, component_gap: 16, card_padding: 24,
  content_width: 1120, wide_content_width: 1440, header_height: 64, navigation_width: 256,
  control_radius: 8, card_radius: 12, border_width: 1, shadow_preset: 'subtle',
  control_height: 48, button_size: 'md', icon_size: 20, input_density: 'comfortable',
  focus_ring_width: 2, card_treatment: 'bordered', navigation_treatment: 'plain',
  field_treatment: 'outline', button_treatment: 'solid', motion_preset: 'reduced', transition_duration: 160,
}) satisfies SiteDesignSystem;
