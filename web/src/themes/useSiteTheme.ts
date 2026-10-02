'use client';

import { useActiveThemeAssets, useApiInfo } from '@platform/api-client';
import { useMemo } from 'react';
import { resolveSiteTheme } from './registry';
import { compiledSiteThemeKeys } from './registry';

export function useSiteTheme() {
  const info = useApiInfo();
  const themeKey = info.data?.theme_key;
  const needsAssets = Boolean(themeKey && !compiledSiteThemeKeys().includes(themeKey));
  const assets = useActiveThemeAssets({ enabled: needsAssets });
  return useMemo(
    () => {
      if (needsAssets && assets.isLoading) return resolveSiteTheme(undefined);
      if (needsAssets && assets.error && !assets.data) throw assets.error;
      return resolveSiteTheme(themeKey, assets.data);
    },
    [themeKey, assets.data, assets.isLoading, assets.error, needsAssets],
  );
}
