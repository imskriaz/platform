/** Bounded presentation choices; template source and content stay with their owners. */
import { validExtensionKey, validExtensionVersion } from './manifest.ts';
export const THEME_PART_SLOTS = Object.freeze(['header', 'footer', 'navigation'] as const);
export const THEME_LAYOUT_VIEWPORTS = Object.freeze(['mobile', 'tablet', 'desktop'] as const);
export const THEME_WIDGET_AREA_ID_PATTERN = /^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*$/u;
export const DEFAULT_THEME_WIDGET_AREAS = Object.freeze([
  { id: 'header.primary', label: 'Header' }, { id: 'header.secondary', label: 'Header second row' },
  { id: 'sidebar.primary', label: 'Primary sidebar' }, { id: 'member.right', label: 'Member right rail' },
  { id: 'public.footer', label: 'Public footer' },
  { id: 'footer.column.1', label: 'Footer column 1' }, { id: 'footer.column.2', label: 'Footer column 2' },
  { id: 'footer.column.3', label: 'Footer column 3' }, { id: 'footer.column.4', label: 'Footer column 4' },
].map((area) => Object.freeze(area)));
export const DEFAULT_THEME_MENU_LOCATIONS = Object.freeze([
  { id: 'primary', label: 'Primary navigation' }, { id: 'network', label: 'Network navigation' },
  { id: 'utility', label: 'Utility navigation' }, { id: 'special', label: 'Highlighted member action' },
].map((area) => Object.freeze(area)));
export const THEME_RESPONSIVE_FIELDS = Object.freeze({
  page_gutter: [12, 64], header_height: [40, 120], content_width: [640, 1600], navigation_width: [180, 420],
} as const);
export type ThemePartSlot = typeof THEME_PART_SLOTS[number];
export type ThemeResponsiveField = keyof typeof THEME_RESPONSIVE_FIELDS;
export type ThemeResponsiveLayout = { viewport: typeof THEME_LAYOUT_VIEWPORTS[number] } & Record<ThemeResponsiveField, number | null>;
export type ThemeLayout = {
  version: 1; theme_key: string | null; theme_version: string | null;
  parts: { slot: ThemePartSlot; template_key: string }[];
  responsive: ThemeResponsiveLayout[];
};
export function emptyThemeLayout(): ThemeLayout {
  return { version: 1, theme_key: null, theme_version: null, parts: [], responsive: [] };
}
export function themePartChoices(templates: readonly string[], slot: ThemePartSlot): string[] {
  return templates.filter((key) => key.startsWith(`${slot}.`) && /^(header|footer|navigation)\.[a-z][a-z0-9-]{0,47}$/u.test(key)).sort();
}
export function parseThemeLayout(value: unknown): ThemeLayout {
  object(value, ['version', 'theme_key', 'theme_version', 'parts', 'responsive']);
  if (value.version !== 1 || (value.theme_key !== null && (!validExtensionKey(value.theme_key) || value.theme_key.length > 64))
    || (value.theme_version !== null && !validExtensionVersion(value.theme_version))
    || (value.theme_key === null) !== (value.theme_version === null)) throw new TypeError('The Theme layout identity is invalid.');
  if (!Array.isArray(value.parts) || value.parts.length > 3 || !Array.isArray(value.responsive) || value.responsive.length > 3) throw new TypeError('The Theme layout exceeds its limit.');
  const slots = new Set<string>();
  const parts = value.parts.map((item) => {
    object(item, ['slot', 'template_key']);
    if (!THEME_PART_SLOTS.includes(item.slot as ThemePartSlot) || slots.has(String(item.slot))
      || typeof item.template_key !== 'string' || !themePartChoices([item.template_key], item.slot as ThemePartSlot).length) throw new TypeError('The Theme part is invalid.');
    slots.add(String(item.slot));
    return { slot: item.slot as ThemePartSlot, template_key: item.template_key };
  }).sort((a, b) => a.slot.localeCompare(b.slot));
  const viewports = new Set<string>();
  const responsive = value.responsive.map((item) => {
    object(item, ['viewport', ...Object.keys(THEME_RESPONSIVE_FIELDS)]);
    if (!THEME_LAYOUT_VIEWPORTS.includes(item.viewport as ThemeResponsiveLayout['viewport']) || viewports.has(String(item.viewport))) throw new TypeError('The responsive viewport is invalid.');
    viewports.add(String(item.viewport));
    const result = { viewport: item.viewport } as ThemeResponsiveLayout;
    for (const [field, [minimum, maximum]] of Object.entries(THEME_RESPONSIVE_FIELDS)) {
      const number = item[field];
      if (number !== null && (typeof number !== 'number' || !Number.isInteger(number) || number < minimum || number > maximum)) throw new TypeError('The responsive layout value is invalid.');
      result[field as ThemeResponsiveField] = number as number | null;
    }
    return result;
  }).sort((a, b) => THEME_LAYOUT_VIEWPORTS.indexOf(a.viewport) - THEME_LAYOUT_VIEWPORTS.indexOf(b.viewport));
  if (value.theme_key === null && (parts.length || responsive.length)) throw new TypeError('A Theme is required for layout overrides.');
  return { version: 1, theme_key: value.theme_key as string | null, theme_version: value.theme_version as string | null, parts, responsive };
}
function object(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !keys.includes(key)) || keys.some((key) => !Object.hasOwn(value, key))) throw new TypeError('The Theme layout is invalid.');
}
