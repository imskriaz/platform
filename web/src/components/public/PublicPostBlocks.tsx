'use client';

import { usePublicPostBlocks } from '@platform/api-client';
import { ErrorState, LoadingState, createBlockThemeRegistry, renderShortcodes, type BlockViewport } from '@platform/ui';
import { useEffect, useMemo, useState } from 'react';
import { useSitePresentation } from '@/components/SiteChrome';

export function PublicPostBlocks({ post, path }: { post: { id: string; body_markdown: string }; path: string }) {
  const blocks = usePublicPostBlocks(post.id, { retry: false });
  const { info, presentation, site, theme, extensionRegistry, siteHref, surface, __ } = useSitePresentation();
  const viewport = useBlockViewport();
  const registry = useMemo(() => createBlockThemeRegistry(theme.blockTheme), [theme]);

  if (blocks.isLoading || info.isLoading || presentation.isLoading) return <LoadingState message={__('Loading content…')} />;
  if (blocks.error || info.error || presentation.error || !site) return <ErrorState title={__('Content unavailable')} onRetry={() => Promise.all([blocks.refetch(), info.refetch(), presentation.refetch()])} />;
  if (!blocks.data || blocks.data.blocks.length === 0) {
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

function useBlockViewport(): BlockViewport {
  const [viewport, setViewport] = useState<BlockViewport>('desktop');
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 639px)');
    const tablet = window.matchMedia('(max-width: 1023px)');
    const update = () => setViewport(mobile.matches ? 'mobile' : tablet.matches ? 'tablet' : 'desktop');
    update();
    mobile.addEventListener('change', update);
    tablet.addEventListener('change', update);
    return () => {
      mobile.removeEventListener('change', update);
      tablet.removeEventListener('change', update);
    };
  }, []);
  return viewport;
}
