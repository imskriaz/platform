import { usePosts, type SitePresentation } from '@platform/api-client';
import { useCallback, useEffect, useMemo } from 'react';
import type { CustomiserPreview } from './customiserPreview';
import { customiserAssetURL, projectCustomiserPresentation, publicCustomiserPage } from './customiserPresentation';

export function useCustomiserPresentation(saved: SitePresentation | undefined, preview: CustomiserPreview | null, siteURL: string | undefined) {
  const homeID = preview?.page_settings.homepage_post_id;
  const postsID = preview?.page_settings.posts_post_id;
  const privacyID = preview?.page_settings.privacy_policy_post_id;
  const home = usePosts({ post_id: homeID ?? undefined, limit: 1, offset: 0 }, { enabled: Boolean(homeID), retry: false, refetchOnMount: 'always' });
  const posts = usePosts({ post_id: postsID ?? undefined, limit: 1, offset: 0 }, { enabled: Boolean(postsID), retry: false, refetchOnMount: 'always' });
  const privacy = usePosts({ post_id: privacyID ?? undefined, limit: 1, offset: 0 }, { enabled: Boolean(privacyID), retry: false, refetchOnMount: 'always' });
  const { data: homeData, error: homeError, isPending: homePending } = home;
  const { data: postsData, error: postsError, isPending: postsPending } = posts;
  const { data: privacyData, error: privacyError, isPending: privacyPending } = privacy;
  const projection = useMemo(() => {
    if (!preview || !saved || !siteURL) return { data: saved, loading: false, error: null };
    const selected = [
      [homeID, { data: homeData, error: homeError, isPending: homePending }],
      [postsID, { data: postsData, error: postsError, isPending: postsPending }],
      [privacyID, { data: privacyData, error: privacyError, isPending: privacyPending }],
    ] as const;
    const error = selected.find(([id, query]) => id && query.error)?.[1].error;
    if (error) return { data: undefined, loading: false, error };
    if (selected.some(([id, query]) => id && (query.isPending || !query.data))) return { data: undefined, loading: true, error: null };
    try {
      const pages = selected.map(([id, query]) => id ? publicCustomiserPage(query.data!, id, preview.site_id) : null);
      return { data: projectCustomiserPresentation(saved, preview, siteURL, [pages[0]!, pages[1]!, pages[2]!]), loading: false, error: null };
    } catch (error) { return { data: undefined, loading: false, error: error instanceof Error ? error : new Error('The selected public Page is unavailable.') }; }
  }, [saved, preview, siteURL, homeID, postsID, privacyID, homeData, homeError, homePending, postsData, postsError, postsPending, privacyData, privacyError, privacyPending]);
  const refetchHome = home.refetch, refetchPosts = posts.refetch, refetchPrivacy = privacy.refetch;
  const retry = useCallback(() => Promise.all([
    ...(homeID ? [refetchHome()] : []), ...(postsID ? [refetchPosts()] : []), ...(privacyID ? [refetchPrivacy()] : []),
  ]), [homeID, postsID, privacyID, refetchHome, refetchPosts, refetchPrivacy]);
  return { ...projection, retry };
}

/** Draft metadata belongs only to this iframe document and is restored on exit. */
export function useCustomiserDocumentMetadata(preview: CustomiserPreview | null, siteURL: string | undefined, pathname: string) {
  const siteName = preview?.site_name;
  const iconID = preview?.icon_asset_id;
  useEffect(() => {
    if (siteName === undefined || !siteURL) return;
    const title = document.title;
    const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const icon = existing ?? document.createElement('link');
    const href = existing?.getAttribute('href') ?? null;
    if (!existing) { icon.rel = 'icon'; document.head.append(icon); }
    document.title = siteName;
    icon.href = customiserAssetURL(siteURL, iconID ?? null) ?? 'data:,';
    return () => {
      document.title = title;
      if (!existing) icon.remove();
      else if (href === null) icon.removeAttribute('href');
      else icon.setAttribute('href', href);
    };
  }, [siteName, iconID, siteURL, pathname]);
}
