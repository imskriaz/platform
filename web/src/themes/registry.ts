import { communityTheme } from '@platform/theme-community';
import { twentytwentyfiveTheme } from '@platform/theme-twentytwentyfive';
import { createDeclarativeSiteTheme } from '@platform/ui';
import {
  createSiteThemeRegistry,
  type RegisteredSiteTheme,
  type SiteThemeDefinition,
} from '@platform/ui/site-theme';

const compiledThemesList = Object.freeze([
  twentytwentyfiveTheme,
  communityTheme,
] satisfies readonly RegisteredSiteTheme[]);

const compiledThemes = createSiteThemeRegistry(compiledThemesList, 'twentytwentyfive');
const declarativeThemes = new WeakMap<object, SiteThemeDefinition>();

export function resolveSiteTheme(key: string | null | undefined, assets?: unknown): SiteThemeDefinition {
  const resolution = compiledThemes.resolve(key);
  if (!key || resolution.fallbackReason !== 'unknown') return resolution.theme;
  if (!assets || typeof assets !== 'object') throw new Error('The active Theme assets are unavailable.');
  let theme = declarativeThemes.get(assets);
  if (theme && theme.key !== key) throw new Error('The active Theme assets do not match the Site.');
  if (!theme) {
    theme = createDeclarativeSiteTheme(assets, twentytwentyfiveTheme.theme, key);
    declarativeThemes.set(assets, theme);
  }
  return theme;
}

export function compiledSiteThemeKeys(): readonly string[] {
  return compiledThemes.keys();
}
