'use client';

import { usePosts } from '@platform/api-client';
import { ErrorState, LoadingState, RemoteDataContainer } from '@platform/ui';
import { notFound, useParams } from 'next/navigation';
import { SitePageChrome, useSitePresentation } from '@/components/SiteChrome';
import { formatMediumDate } from '@/lib/dateFormat';

export default function SelectedSitePage() {
  const parameters = useParams<{ sitePath?: string[] }>();
  const path = (parameters.sitePath ?? []).join('/');
  const { info, presentation, theme, locale, __ } = useSitePresentation();
  const postsPage = presentation.data?.posts_post;
  const privacyPage = presentation.data?.privacy_policy_post;
  const showsPosts = Boolean(postsPage && path === postsPage.slug);
  const posts = usePosts(
    { limit: presentation.data?.posts_per_page ?? 10, offset: 0, locale },
  );

  if (info.isLoading || presentation.isLoading) return <SitePageChrome><LoadingState message={__('Loading Page…')} /></SitePageChrome>;
  if (info.error || presentation.error) return <SitePageChrome><ErrorState title={__('Page unavailable')} onRetry={() => Promise.all([info.refetch(), presentation.refetch()])} /></SitePageChrome>;

  if (privacyPage && path === privacyPage.slug) {
    return <SitePageChrome><theme.Page title={privacyPage.title}><div className="whitespace-pre-wrap">{privacyPage.body_markdown}</div></theme.Page></SitePageChrome>;
  }
  if (!postsPage || !showsPosts) notFound();

  return (
    <SitePageChrome>
      <theme.Page title={postsPage.title || __('Posts')}>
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
