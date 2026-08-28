import type { SiteDesignSystem } from '@platform/api-client';
import type { CSSProperties } from 'react';

type SiteStyle = CSSProperties & Record<`--${string}`, string | number>;

const FONT_STACKS = {
  system: 'system-ui, sans-serif',
  sans: 'var(--font-dm-sans), system-ui, sans-serif',
  serif: 'Georgia, Times New Roman, serif',
  mono: 'var(--font-dm-mono), ui-monospace, monospace',
} as const;

const SHADOWS = {
  none: 'none',
  subtle: '0 1px 3px rgb(15 23 42 / 0.10)',
  standard: '0 8px 24px rgb(15 23 42 / 0.14)',
} as const;

const BUTTON_FONT_SIZES = { sm: '0.8125rem', md: '0.875rem', lg: '1rem' } as const;
const BUTTON_PADDING = { sm: '0.75rem', md: '1rem', lg: '1.25rem' } as const;
const INPUT_PADDING = { compact: '0.625rem', comfortable: '0.75rem', spacious: '1rem' } as const;

export function siteDesignSystemStyle(value: SiteDesignSystem | undefined): SiteStyle | undefined {
  if (!value) return undefined;
  return {
    '--appearance-primary': value.primary_color,
    '--appearance-secondary': value.secondary_color,
    '--appearance-accent': value.accent_color,
    '--appearance-background': value.background_color,
    '--appearance-surface': value.surface_color,
    '--appearance-text': value.text_color,
    '--appearance-muted-text': value.muted_text_color,
    '--appearance-border': value.border_color,
    '--appearance-link': value.link_color,
    '--appearance-focus': value.focus_color,
    '--site-primary': 'var(--appearance-primary)',
    '--site-secondary': 'var(--appearance-secondary)',
    '--site-accent': 'var(--appearance-accent)',
    '--site-background': 'var(--appearance-resolved-background, var(--appearance-background))',
    '--site-surface': 'var(--appearance-resolved-surface, var(--appearance-surface))',
    '--site-text': 'var(--appearance-resolved-text, var(--appearance-text))',
    '--site-muted-text': 'var(--appearance-resolved-muted-text, var(--appearance-muted-text))',
    '--site-border': 'var(--appearance-resolved-border, var(--appearance-border))',
    '--site-link': 'var(--appearance-resolved-link, var(--appearance-link))',
    '--site-focus': 'var(--appearance-resolved-focus, var(--appearance-focus))',
    '--site-on-primary': 'var(--appearance-resolved-on-primary, var(--appearance-surface))',
    '--site-success': value.success_color,
    '--site-warning': value.warning_color,
    '--site-danger': value.danger_color,
    '--background': 'var(--site-background)',
    '--surface': 'var(--site-surface)',
    '--surface-2': 'var(--site-background)',
    '--text-primary': 'var(--site-text)',
    '--text-secondary': 'var(--site-muted-text)',
    '--text-muted': 'var(--site-muted-text)',
    '--border': 'var(--site-border)',
    '--border-strong': 'var(--site-border)',
    '--accent': 'var(--appearance-resolved-accent, var(--site-primary))',
    '--accent-hover': 'var(--site-link)',
    '--accent-subtle': 'var(--site-background)',
    '--teal-600': 'var(--site-focus)',
    '--teal-700': 'var(--site-link)',
    '--site-font-body': FONT_STACKS[value.body_font],
    '--site-font-heading': FONT_STACKS[value.heading_font],
    '--site-font-size': `${value.base_font_size}px`,
    '--site-heading-scale': value.heading_scale,
    '--site-line-height': value.body_line_height,
    '--site-heading-weight': value.heading_weight,
    '--site-letter-spacing': `${value.letter_spacing}em`,
    '--site-spacing-scale': value.spacing_scale,
    '--site-page-gutter': `${value.page_gutter}px`,
    '--site-section-gap': `${value.section_gap}px`,
    '--site-component-gap': `${value.component_gap}px`,
    '--site-card-padding': `${value.card_padding}px`,
    '--site-content-width': `${value.content_width}px`,
    '--site-wide-width': `${value.wide_content_width}px`,
    '--site-header-height': `${value.header_height}px`,
    '--site-navigation-width': `${value.navigation_width}px`,
    '--site-control-radius': `${value.control_radius}px`,
    '--site-card-radius': `${value.card_radius}px`,
    '--site-border-width': `${value.border_width}px`,
    '--site-shadow': SHADOWS[value.shadow_preset],
    '--site-control-height': `${value.control_height}px`,
    '--site-button-font-size': BUTTON_FONT_SIZES[value.button_size],
    '--site-button-padding': BUTTON_PADDING[value.button_size],
    '--site-input-padding': INPUT_PADDING[value.input_density],
    '--site-icon-size': `${value.icon_size}px`,
    '--site-focus-width': `${value.focus_ring_width}px`,
    '--site-card-border-width': value.card_treatment === 'bordered' ? `${value.border_width}px` : '0px',
    '--site-card-shadow': value.card_treatment === 'elevated' ? SHADOWS[value.shadow_preset] : 'none',
    '--site-navigation-background': value.navigation_treatment === 'filled' ? 'var(--site-primary)' : 'var(--site-surface)',
    '--site-navigation-border-width': value.navigation_treatment === 'bordered' ? `${value.border_width}px` : '0px',
    '--site-field-background': value.field_treatment === 'filled' ? 'var(--site-background)' : 'var(--site-surface)',
    '--site-field-border-width': value.field_treatment === 'underline' ? `0 0 ${value.border_width}px` : `${value.border_width}px`,
    '--site-button-background': value.button_treatment === 'outline' ? 'transparent' : 'var(--site-primary)',
    '--site-button-color': value.button_treatment === 'outline' ? 'var(--site-link)' : 'var(--site-on-primary)',
    '--site-button-border-width': value.button_treatment === 'soft' ? '0px' : `${value.border_width}px`,
    '--site-transition': value.motion_preset === 'none'
      ? '0ms'
      : `${value.motion_preset === 'reduced' ? Math.min(value.transition_duration, 100) : value.transition_duration}ms`,
    fontFamily: FONT_STACKS[value.body_font],
    fontSize: `${value.base_font_size}px`,
    lineHeight: value.body_line_height,
    color: 'var(--site-text)',
    backgroundColor: 'var(--site-background)',
  };
}
