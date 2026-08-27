import type { SiteDesignSystem, SiteDesignSystemInput, SiteDesignSystemSources } from '@platform/api-client';

export type { SiteDesignSystem, SiteDesignSystemInput, SiteDesignSystemSources };

export const DESIGN_SYSTEM_KEYS = [
  'logo_asset_id', 'primary_color', 'secondary_color', 'accent_color', 'background_color', 'surface_color',
  'text_color', 'muted_text_color', 'border_color', 'link_color', 'focus_color', 'success_color', 'warning_color',
  'danger_color', 'body_font', 'heading_font', 'base_font_size', 'heading_scale', 'body_line_height', 'heading_weight',
  'letter_spacing', 'spacing_scale', 'page_gutter', 'section_gap', 'component_gap', 'card_padding', 'content_width',
  'wide_content_width', 'header_height', 'navigation_width', 'control_radius', 'card_radius', 'border_width',
  'shadow_preset', 'control_height', 'button_size', 'icon_size', 'input_density', 'focus_ring_width', 'card_treatment',
  'navigation_treatment', 'field_treatment', 'button_treatment', 'motion_preset', 'transition_duration',
] as const satisfies readonly (keyof SiteDesignSystem)[];

const COLOR_KEYS = DESIGN_SYSTEM_KEYS.filter((key) => key.endsWith('_color'));
const INTEGER_KEYS = new Set<keyof SiteDesignSystem>([
  'base_font_size', 'heading_weight', 'page_gutter', 'section_gap', 'component_gap', 'card_padding', 'content_width',
  'wide_content_width', 'header_height', 'navigation_width', 'control_radius', 'card_radius', 'border_width',
  'control_height', 'icon_size', 'focus_ring_width', 'transition_duration',
]);
const NUMBER_KEYS = new Set<keyof SiteDesignSystem>(['heading_scale', 'body_line_height', 'letter_spacing', 'spacing_scale']);
const RANGES: Partial<Record<keyof SiteDesignSystem, readonly [number, number]>> = {
  base_font_size: [14, 20], heading_scale: [1.1, 1.5], body_line_height: [1.2, 2.2], letter_spacing: [-.05, .1],
  spacing_scale: [.75, 1.5], page_gutter: [12, 64], section_gap: [8, 96], component_gap: [4, 48], card_padding: [8, 48],
  content_width: [640, 1600], wide_content_width: [960, 2200], header_height: [40, 120], navigation_width: [180, 420],
  control_radius: [0, 24], card_radius: [0, 32], border_width: [0, 4], control_height: [40, 64], icon_size: [14, 32],
  focus_ring_width: [1, 4], transition_duration: [0, 400],
};
const OPTIONS: Partial<Record<keyof SiteDesignSystem, readonly (string | number)[]>> = {
  body_font: ['system', 'sans', 'serif', 'mono'], heading_font: ['system', 'sans', 'serif', 'mono'],
  heading_weight: [500, 600, 700, 800], shadow_preset: ['none', 'subtle', 'standard'], button_size: ['sm', 'md', 'lg'],
  input_density: ['compact', 'comfortable', 'spacious'], card_treatment: ['flat', 'bordered', 'elevated'],
  navigation_treatment: ['plain', 'bordered', 'filled'], field_treatment: ['outline', 'underline', 'filled'],
  button_treatment: ['solid', 'soft', 'outline'], motion_preset: ['none', 'reduced', 'standard'],
};

export function normalizeDesignSystem(input: SiteDesignSystemInput, primary: boolean): SiteDesignSystemInput {
  const normalized = {} as SiteDesignSystemInput;
  for (const key of DESIGN_SYSTEM_KEYS) {
    const value = input[key];
    if (primary && key !== 'logo_asset_id' && value === null) throw new Error('Primary Site style values cannot be empty.');
    if (value === null) {
      normalized[key] = null;
      continue;
    }
    if (COLOR_KEYS.includes(key as typeof COLOR_KEYS[number]) && (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/u.test(value))) {
      throw new Error('A Site style color is invalid.');
    }
    if (INTEGER_KEYS.has(key) && (!Number.isInteger(value) || !Number.isFinite(value))) throw new Error('A Site style number is invalid.');
    if (NUMBER_KEYS.has(key) && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error('A Site style number is invalid.');
    const range = RANGES[key];
    if (range && (typeof value !== 'number' || value < range[0] || value > range[1])) throw new Error('A Site style number is outside the supported range.');
    const options = OPTIONS[key];
    if (options && !options.includes(value as never)) throw new Error('A Site style choice is invalid.');
    if (key === 'logo_asset_id' && (typeof value !== 'string' || !/^[1-9][0-9]*$/u.test(value))) throw new Error('The Site logo is invalid.');
    normalized[key] = value as never;
  }
  return normalized;
}

export function parseDesignValue(key: keyof SiteDesignSystem, value: unknown): SiteDesignSystem[keyof SiteDesignSystem] {
  if (key === 'logo_asset_id') return typeof value === 'string' ? value : null;
  if (INTEGER_KEYS.has(key)) return Number(value);
  if (NUMBER_KEYS.has(key)) return Number(value);
  return String(value);
}

export function designValueKind(key: keyof SiteDesignSystem): 'text' | 'integer' | 'decimal' {
  if (INTEGER_KEYS.has(key)) return 'integer';
  if (NUMBER_KEYS.has(key)) return 'decimal';
  return 'text';
}

export function sourceMap(overrides: Set<keyof SiteDesignSystem>): SiteDesignSystemSources {
  return Object.fromEntries(DESIGN_SYSTEM_KEYS.map((key) => [key, overrides.has(key) ? 'custom' : 'default'])) as SiteDesignSystemSources;
}
