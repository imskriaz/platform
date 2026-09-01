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
const reportedInvalidThemes = new Set<string>();
const declarativeThemes = new WeakMap<object, SiteThemeDefinition>();

export function resolveSiteTheme(key: string | null | undefined, assets?: unknown): SiteThemeDefinition {
  const resolution = compiledThemes.resolve(key);
  if (!key || resolution.fallbackReason !== 'unknown') return resolution.theme;
  try {
    if (!assets || typeof assets !== 'object') throw new Error('The active Theme assets are unavailable.');
    let theme = declarativeThemes.get(assets);
    if (!theme) {
      theme = createDeclarativeSiteTheme(assets, twentytwentyfiveTheme.theme, key);
      declarativeThemes.set(assets, theme);
    }
    return theme;
  } catch (error) {
    if (!reportedInvalidThemes.has(key) && assets !== undefined) {
      reportedInvalidThemes.add(key);
      console.error(`The active declarative Site Theme ${key} is invalid.`, error);
    }
  }
  return resolution.theme;
}

export function compiledSiteThemeKeys(): readonly string[] {
  return compiledThemes.keys();
}
