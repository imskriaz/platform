'use client';

import { useActiveThemeAssets, useApiInfo, useAuthSession, usePublicSitePresentation } from '@platform/api-client';
import { useCallback, useMemo } from 'react';
import { resolveSiteTheme, resolveSiteThemeFallback } from './registry';
import { useCustomiserPreview } from '@/lib/useCustomiserPreview';

/** Authoring retains its draft when a Theme dependency is temporarily unavailable. */
export function useSiteThemeState() {
  const info = useApiInfo();
  const session = useAuthSession({ enabled: info.data?.status === 'private', retry: false });
  const canReadAssets = Boolean(info.data) && (info.data?.status !== 'private' || session.data?.authenticated === true);
  const presentation = usePublicSitePresentation({ enabled: canReadAssets });
  const preview = useCustomiserPreview(info.data?.site_id);
  const layout = preview?.theme_layout ?? presentation.data?.theme_layout;
  const themeKey = info.data?.theme_key;
  const needsAssets = Boolean(themeKey);
  const assets = useActiveThemeAssets({ enabled: needsAssets && canReadAssets });
  const { refetch: refetchInfo } = info;
  const { refetch: refetchAssets } = assets;
  const { refetch: refetchSession } = session;
  const retry = useCallback(async () => {
    const latest = await refetchInfo();
    if (!latest.data) return;
    const authenticated = latest.data.status !== 'private' || (await refetchSession()).data?.authenticated === true;
    if (latest.data.theme_key && authenticated) await refetchAssets();
  }, [refetchInfo, refetchAssets, refetchSession]);
  return useMemo(
    () => {
      if (!info.data) return { theme: resolveSiteThemeFallback(), loading: info.isPending, error: info.error, available: false, retry };
      if (needsAssets && (!canReadAssets || !assets.data)) return { theme: resolveSiteThemeFallback(themeKey), loading: canReadAssets ? assets.isPending : session.isPending, error: canReadAssets ? assets.error : session.error, available: false, retry };
      try { return { theme: resolveSiteTheme(themeKey, assets.data, layout), loading: info.isLoading, error: (needsAssets ? assets.error : null) ?? info.error, available: true, retry }; }
      catch (error) { return { theme: resolveSiteThemeFallback(themeKey), loading: false, error, available: false, retry }; }
    },
    [themeKey, info.data, info.isPending, info.isLoading, info.error, assets.data, assets.isPending, assets.error, needsAssets, canReadAssets, session.isPending, session.error, layout, retry],
  );
}

export function useSiteTheme() {
  const state = useSiteThemeState();
  if (state.error && !state.available) throw state.error;
  return state.theme;
}
