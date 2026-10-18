'use client';

import { useBlockTypes, usePublicPostBlocks } from '@platform/api-client';
import { ErrorState, LoadingState, createBlockThemeRegistry, renderShortcodes } from '@platform/ui';
import { useMemo } from 'react';
import { useSitePresentation } from '@/components/SiteChrome';
import { createInstalledBlockTheme, unavailableBlockRenderer } from '@/extensions/installed-blocks';
import { useBlockViewport } from '@/lib/blockViewport';
import { useCustomiserFrameMode } from '@/lib/useCustomiserFrameMode';

export function PublicPostBlocks({ post, path, postType }: { post: { id: string; body_markdown: string; post_type?: string; source_site_id?: string }; path: string; postType?: 'page' }) {
  const frameMode = useCustomiserFrameMode();
  const blocks = usePublicPostBlocks(post.id, { retry: false });
  const catalog = useBlockTypes({ retry: false });
  const { info, presentation, site, theme, extensionRegistry, siteHref, surface, __ } = useSitePresentation();
  const viewport = useBlockViewport();
  const registry = useMemo(() => {
    try { return createBlockThemeRegistry(createInstalledBlockTheme(theme.blockTheme, catalog.data?.items ?? [], undefined, siteHref, __, theme), unavailableBlockRenderer(__('This block is unavailable. Its content is preserved.'))); }
    catch { return undefined; }
  }, [theme, catalog.data?.items, siteHref, __]);

  if (blocks.isLoading || catalog.isLoading || info.isLoading || presentation.isLoading) return <LoadingState message={__('Loading content…')} />;
  if (blocks.error || catalog.error || info.error || presentation.error || !site || !registry) return <ErrorState title={__('Content unavailable')} onRetry={() => Promise.all([blocks.refetch(), catalog.refetch(), info.refetch(), presentation.refetch()])} />;
  if (!blocks.data) return <ErrorState title={__('Content unavailable')} onRetry={() => { void blocks.refetch(); }} />;
  if (blocks.data.content_mode === 'markdown') {
    return (
      <div className="whitespace-pre-wrap leading-7" data-site-post-id={post.id} data-site-post-type={post.post_type ?? postType} data-site-post-site-id={post.source_site_id ?? (postType === 'page' ? info.data?.site_id : undefined)}>
        {renderShortcodes(post.body_markdown, extensionRegistry, { path, siteHref, site, surface })}
      </div>
    );
  }
  return (
    <div data-public-block-tree={blocks.data.revision} data-site-post-id={post.id} data-site-post-type={post.post_type ?? postType} data-site-post-site-id={post.source_site_id ?? (postType === 'page' ? info.data?.site_id : undefined)}>
      {registry.render(blocks.data, { mode: frameMode === 'preview' ? 'preview' : 'public', viewport, path, postId: post.id, siteHref, site })}
    </div>
  );
}
