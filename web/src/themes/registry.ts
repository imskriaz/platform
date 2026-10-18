import { communityTheme } from '@platform/theme-community';
import { twentytwentyfiveTheme } from '@platform/theme-twentytwentyfive';
import { createDeclarativeSiteTheme, applyCompiledThemeTemplateParts, applyCompiledThemePageTemplates } from '@platform/ui';
import type { ThemeLayout } from '@platform/extensions/theme-layout';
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
const compiledPageThemes = new WeakMap<object, SiteThemeDefinition>();

/** Trusted React slots can bootstrap sign-in before protected Page assets are readable. */
export function resolveSiteThemeFallback(key?: string | null): SiteThemeDefinition {
  return compiledThemes.resolve(key).theme;
}

export function resolveSiteTheme(key: string | null | undefined, assets?: unknown, layout?: ThemeLayout): SiteThemeDefinition {
  const resolution = compiledThemes.resolve(key);
  if (!key || resolution.fallbackReason !== 'unknown') {
    const compiled = compiledThemesList.find((item) => item.theme.key === resolution.theme.key)!;
    let base = resolution.theme;
    if (!assets || typeof assets !== 'object') {
      if (key) throw new Error('The active Theme assets are unavailable.');
      return base;
    }
    let adapted = compiledPageThemes.get(assets);
    if (adapted && adapted.key !== base.key) throw new Error('The active Theme assets do not match the Site.');
    if (!adapted) {
      adapted = applyCompiledThemePageTemplates(base, compiled.manifest.version, assets);
      compiledPageThemes.set(assets, adapted);
    }
    base = adapted;
    return applyCompiledThemeTemplateParts(base, compiled.manifest.version, assets, layout);
  }
  if (!assets || typeof assets !== 'object') throw new Error('The active Theme assets are unavailable.');
  if (layout?.parts.length) return createDeclarativeSiteTheme(assets, twentytwentyfiveTheme.theme, key, layout);
  let theme = declarativeThemes.get(assets);
  if (theme && theme.key !== key) throw new Error('The active Theme assets do not match the Site.');
  if (!theme) {
    theme = createDeclarativeSiteTheme(assets, twentytwentyfiveTheme.theme, key);
    declarativeThemes.set(assets, theme);
  }
  return theme;
}
