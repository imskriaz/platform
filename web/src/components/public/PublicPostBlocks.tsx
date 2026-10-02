'use client';

import { useBlockTypes, usePublicPostBlocks } from '@platform/api-client';
import { ErrorState, LoadingState, createBlockThemeRegistry, renderShortcodes } from '@platform/ui';
import { useMemo } from 'react';
import { useSitePresentation } from '@/components/SiteChrome';
import { createInstalledBlockTheme } from '@/extensions/installed-blocks';
import { useBlockViewport } from '@/lib/blockViewport';

export function PublicPostBlocks({ post, path }: { post: { id: string; body_markdown: string }; path: string }) {
  const blocks = usePublicPostBlocks(post.id, { retry: false });
  const catalog = useBlockTypes({ retry: false });
  const { info, presentation, site, theme, extensionRegistry, siteHref, surface, __ } = useSitePresentation();
  const viewport = useBlockViewport();
  const registry = useMemo(() => {
    try { return createBlockThemeRegistry(createInstalledBlockTheme(theme.blockTheme, catalog.data?.items ?? [])); }
    catch { return undefined; }
  }, [theme, catalog.data?.items]);

  if (blocks.isLoading || catalog.isLoading || info.isLoading || presentation.isLoading) return <LoadingState message={__('Loading content…')} />;
  if (blocks.error || catalog.error || info.error || presentation.error || !site || !registry) return <ErrorState title={__('Content unavailable')} onRetry={() => Promise.all([blocks.refetch(), catalog.refetch(), info.refetch(), presentation.refetch()])} />;
  if (!blocks.data) return <ErrorState title={__('Content unavailable')} onRetry={() => { void blocks.refetch(); }} />;
  if (blocks.data.content_mode === 'markdown') {
    return (
      <div className="whitespace-pre-wrap leading-7">
        {renderShortcodes(post.body_markdown, extensionRegistry, { path, siteHref, site, surface })}
      </div>
    );
  }
  return (
    <div data-public-block-tree={blocks.data.revision}>
      {registry.render(blocks.data, { mode: 'public', viewport, path, postId: post.id, site })}
    </div>
  );
}
