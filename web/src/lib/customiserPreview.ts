import type { SiteDesignSystem, SiteNavigationPlacement, SiteWidgetPlacement, UpdateSitePresentation } from '@platform/api-client';
import { parseThemeLayout, type ThemeLayout } from '@platform/extensions/theme-layout';
import { validateContractSchema } from '@platform/api-client/validation';
import type { AppearanceMode } from '@/components/AppearanceMode';
export const MAX_CUSTOMISER_PREVIEW_BYTES = 256 * 1024;

/** Identify the owned preview before its first message or any respondent effects. */
export function isCustomiserPreviewFrame(): boolean {
  if (typeof window === 'undefined' || window.parent === window) return false;
  try {
    const channel = window.frameElement?.getAttribute('data-customiser-channel');
    return window.parent.location.origin === window.location.origin && typeof channel === 'string'
      && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(channel);
  } catch { return false; }
}

export type CustomiserPreview = {
  kind: 'platform.customiser.preview'; version: 2; channel: string; site_id: string;
  site_name: string; tagline: string; icon_asset_id: string | null; design_system: SiteDesignSystem;
  appearance_mode: AppearanceMode;
  page_settings: Pick<UpdateSitePresentation, 'homepage_mode' | 'homepage_post_id' | 'posts_post_id' | 'privacy_policy_post_id' | 'cover_asset_id'>;
  navigation_items: SiteNavigationPlacement[]; widgets: SiteWidgetPlacement[]; theme_layout: ThemeLayout;
};
export function parseCustomiserPreview(value: unknown, channel: string): CustomiserPreview | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as CustomiserPreview;
  if (Object.keys(input).some((key) => !['kind', 'version', 'channel', 'site_id', 'site_name', 'tagline', 'icon_asset_id', 'appearance_mode', 'page_settings', 'design_system', 'navigation_items', 'widgets', 'theme_layout'].includes(key))) return null;
  const validID = (value: unknown): value is string => typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.test(value) && BigInt(value) <= 9223372036854775807n;
  if (input.kind !== 'platform.customiser.preview' || input.version !== 2 || input.channel !== channel
    || !validID(input.site_id) || typeof input.site_name !== 'string' || [...input.site_name].length > 160
    || typeof input.tagline !== 'string' || [...input.tagline].length > 240 || (input.icon_asset_id !== null && !validID(input.icon_asset_id))
    || !['system', 'light', 'dark'].includes(input.appearance_mode)
    || !Array.isArray(input.navigation_items) || input.navigation_items.length > 200 || !Array.isArray(input.widgets) || input.widgets.length > 100
    || !input.design_system || typeof input.design_system !== 'object' || Array.isArray(input.design_system)) return null;
  try {
    const pages = input.page_settings;
    if (!pages || typeof pages !== 'object' || Array.isArray(pages)
      || Object.keys(pages).length !== 5 || Object.keys(pages).some((key) => !['homepage_mode', 'homepage_post_id', 'posts_post_id', 'privacy_policy_post_id', 'cover_asset_id'].includes(key))
      || !['latest_posts', 'page'].includes(pages.homepage_mode)
      || [pages.homepage_post_id, pages.posts_post_id, pages.privacy_policy_post_id, pages.cover_asset_id].some((id) => id !== null && !validID(id))
      || (pages.homepage_mode === 'page') !== (pages.homepage_post_id !== null)
      || (pages.homepage_post_id !== null && pages.homepage_post_id === pages.posts_post_id)) return null;
    // A small same-origin editor message never accepts executable values or unbounded state.
    validateContractSchema('SiteDesignSystem', input.design_system);
    const navigationIDs = new Set<string>(); const navigationPositions = new Set<string>();
    for (const item of input.navigation_items) {
      validateContractSchema('SiteNavigationPlacement', item);
      const position = `${item.location_id}\0${item.position}`;
      if (navigationIDs.has(item.item_key) || navigationPositions.has(position)) return null;
      navigationIDs.add(item.item_key); navigationPositions.add(position);
    }
    const widgetIDs = new Set<string>(); const widgetPositions = new Set<string>();
    for (const item of input.widgets) {
      validateContractSchema('SiteWidgetPlacement', item);
      const position = `${item.sidebar_id}\0${item.position}`;
      if (widgetIDs.has(item.placement_id) || widgetPositions.has(position) || (item.source_post_id === null) !== (item.source_client_id === null)) return null;
      widgetIDs.add(item.placement_id); widgetPositions.add(position);
    }
    validateContractSchema('SiteThemeLayout', input.theme_layout);
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > MAX_CUSTOMISER_PREVIEW_BYTES) return null;
    return { ...input, theme_layout: parseThemeLayout(input.theme_layout) };
  } catch { return null; }
}
