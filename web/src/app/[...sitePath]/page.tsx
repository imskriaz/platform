'use client';

import { usePosts, type PublishedPostArchiveContext } from '@platform/api-client';
import { ErrorState, LoadingState, RemoteDataContainer } from '@platform/ui';
import { useParams } from 'react-router';
import NotFound from '../not-found';
import { SitePageChrome, useSitePresentation } from '@/components/SiteChrome';
import { formatMediumDate } from '@/lib/dateFormat';
import { PublicPostDiscussion } from '@/components/public/PublicPostDiscussion';
import { PublicPostBlocks } from '@/components/public/PublicPostBlocks';
import { publicArchiveRoute } from '@/lib/publicArchive';
import type { MessageTranslator } from '@/lib/messageTranslator';

export default function SelectedSitePage() {
  const parameters = useParams();
  const path = parameters['*'] ?? '';
  const { info, presentation, theme, locale, __ } = useSitePresentation();
  const postsPage = presentation.data?.posts_post;
  const privacyPage = presentation.data?.privacy_policy_post;
  const showsPosts = Boolean(postsPage && path === postsPage.slug);
  const postsPerPage = presentation.data?.posts_per_page ?? 10;
  const archive = presentation.data
    ? publicArchiveRoute(path, presentation.data.archive_bases)
    : undefined;
  const posts = usePosts(
    {
      limit: showsPosts || archive ? postsPerPage : 100,
      offset: 0,
      locale,
      ...archive?.query,
    },
    { enabled: Boolean(presentation.data) },
  );

  if (info.isLoading || presentation.isLoading) return <SitePageChrome><LoadingState message={__('Loading Page…')} /></SitePageChrome>;
  if (info.error || presentation.error) return <SitePageChrome><ErrorState title={__('Page unavailable')} onRetry={() => Promise.all([info.refetch(), presentation.refetch()])} /></SitePageChrome>;

  if (privacyPage && path === privacyPage.slug) {
    return <SitePageChrome><theme.Page title={privacyPage.title}><PublicPostBlocks post={privacyPage} path={`/${path}`} /></theme.Page></SitePageChrome>;
  }
  if (archive) {
    const context = posts.data?.archive_context;
    if (posts.data && (!context || context.template !== archive.template)) return <NotFound />;
    const routeLabel = Object.values(archive.query)[0] ?? '';
    return (
      <SitePageChrome>
        <theme.Page title={context ? archiveTitle(context, __) : routeLabel} template={archive.template}>
          <RemoteDataContainer
            data={posts.data}
            emptyTitle={__('No posts found')}
            emptyDescription={__('No published content matches this archive.')}
            error={posts.error}
            isLoading={posts.isLoading}
            isEmpty={(data) => data.items.length === 0}
            onRetry={() => posts.refetch()}
          >
            {(data) => <theme.Collection>{data.items.map((item) => <theme.Card key={item.id} eyebrow={item.post_type} title={item.title} description={item.excerpt || item.body_markdown} metadata={item.published_at ? formatMediumDate(item.published_at, '') : item.status} />)}</theme.Collection>}
          </RemoteDataContainer>
        </theme.Page>
      </SitePageChrome>
    );
  }
  const post = posts.data?.items.find((candidate) => {
    const permalink = candidate.permalink_path.replace(/^\/+|\/+$/gu, '');
    const slug = candidate.slug.replace(/^\/+|\/+$/gu, '');
    return path === permalink || path === slug;
  });
  if (post) {
    return (
      <SitePageChrome>
        <theme.Page title={post.title} template="single">
          <article className="space-y-4">
            <p className="text-sm text-[var(--text-secondary,#646970)]">
              {post.published_at ? formatMediumDate(post.published_at, '') : post.status}
            </p>
            <PublicPostBlocks post={post} path={`/${path}`} />
          </article>
          <PublicPostDiscussion post={post} postsPath={postsPage?.slug ? `/${postsPage.slug}` : '/'} />
        </theme.Page>
      </SitePageChrome>
    );
  }
  if (posts.isLoading) return <SitePageChrome><LoadingState message={__('Loading Page…')} /></SitePageChrome>;
  if (posts.error) return <SitePageChrome><ErrorState title={__('Page unavailable')} onRetry={() => posts.refetch()} /></SitePageChrome>;
  if (!postsPage || !showsPosts) return <NotFound />;

  return (
    <SitePageChrome>
      <theme.Page title={postsPage.title || __('Posts')} template="archive">
        <RemoteDataContainer
          data={posts.data}
          emptyTitle={__('Nothing published yet')}
          emptyDescription={__('Content published on this Site will appear here.')}
          error={posts.error}
          isLoading={posts.isLoading}
          isEmpty={(data) => data.items.length === 0}
          onRetry={() => posts.refetch()}
        >
          {(data) => <theme.Collection>{data.items.map((post) => <theme.Card key={post.id} eyebrow={post.post_type} title={post.title} description={post.body_markdown} metadata={post.published_at ? formatMediumDate(post.published_at, '') : post.status} />)}</theme.Collection>}
        </RemoteDataContainer>
      </theme.Page>
    </SitePageChrome>
  );
}

function archiveTitle(context: PublishedPostArchiveContext, translate: MessageTranslator): string {
  if (context.template === 'category') return translate('Category: {name}', { name: context.label });
  if (context.template === 'tag') return translate('Tag: {name}', { name: context.label });
  if (context.template === 'author') return translate('Posts by {name}', { name: context.label });
  return translate('Search results for {query}', { query: context.label });
}
