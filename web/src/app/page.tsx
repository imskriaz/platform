"use client";

import { usePosts } from "@platform/api-client";
import { ErrorState, RemoteDataContainer } from "@platform/ui";
import { SitePageChrome, useSitePresentation } from "@/components/SiteChrome";
import { SiteLink as Link } from "@/components/SitePathProvider";
import { formatMediumDate } from "@platform/ui/date-format";
import { PublicPostBlocks } from "@/components/public/PublicPostBlocks";
import { PublicPostContent } from "@/components/public/PublicPostContent";
import { useSearchParams } from "react-router";

export default function HomePage() {
  const [searchParams] = useSearchParams();
  const requestedPostId = searchParams.get('p');
  const { info, presentation, session, site, surface, navigation, theme, layoutAreas, locale, __ } =
    useSitePresentation();
  const posts = usePosts(
    { limit: requestedPostId ? 1 : presentation.data?.posts_per_page ?? 10, offset: 0, locale, ...(requestedPostId ? { post_id: requestedPostId } : {}) },
    { enabled: Boolean(presentation.data), retry: false },
  );

  if (info.isLoading || presentation.isLoading) {
    return (
      <main
        className="grid min-h-screen place-items-center bg-slate-50 px-6"
        aria-busy="true"
      >
        <div className="w-full max-w-6xl space-y-5" role="status">
          <div className="h-8 w-52 animate-pulse rounded-[var(--site-control-radius)] bg-[var(--surface-2)]" />
          <div className="h-52 animate-pulse rounded-2xl bg-slate-200" />
          <span className="sr-only">{__('Loading Site…')}</span>
        </div>
      </main>
    );
  }

  if (info.error || presentation.error || !info.data || !site) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <ErrorState title={__('Site unavailable')} onRetry={() => Promise.all([info.refetch(), presentation.refetch()])} />
      </div>
    );
  }

  const user = session.data?.authenticated ? session.data.user : undefined;
  const summaries = (posts.data?.items ?? []).map((post) => ({
    id: post.id,
    title: post.title,
    body: post.body_markdown,
    type: post.post_type,
    status: post.status,
    slug: post.slug,
    permalinkPath: post.permalink_path,
    publishedLabel: post.published_at ? formatMediumDate(post.published_at, "") : "",
  }));

  const selectedPost = requestedPostId ? posts.data?.items.find((post) => post.id === requestedPostId) : undefined;
  if (requestedPostId && !selectedPost) {
    return <SitePageChrome><RemoteDataContainer data={posts.data} emptyTitle={__('Content unavailable')} emptyDescription="" error={posts.error} isEmpty={() => true} isLoading={posts.isLoading} onRetry={() => posts.refetch()}>{() => null}</RemoteDataContainer></SitePageChrome>;
  }
  if (requestedPostId && selectedPost) {
    return <SitePageChrome><PublicPostContent post={selectedPost} path={selectedPost.permalink_path} /></SitePageChrome>;
  }

  if (presentation.data?.homepage_mode === 'page' && presentation.data.homepage_post) {
    return (
      <SitePageChrome>
        <div data-site-page-setting="home" data-site-post-id={presentation.data.homepage_post.id} data-site-post-type="page" data-site-post-site-id={info.data.site_id} className="contents"><theme.Page title={presentation.data.homepage_post.title} template={presentation.data.homepage_post.template_key === 'default' ? 'page' : presentation.data.homepage_post.template_key}>
          <PublicPostBlocks post={presentation.data.homepage_post} path="/" postType="page" />
        </theme.Page></div>
      </SitePageChrome>
    );
  }

  return (
    <SitePageChrome>
      <theme.Home
        Link={Link}
        navigation={navigation}
        posts={summaries}
        publicContent={{
          coverUrl: presentation.data?.cover_url ?? undefined,
          eyebrow: info.data.network_name,
          title: __('A stronger alumni community starts here.'),
          description: __('Reconnect with people, follow association updates, and take part in the life of {site}.', { site: info.data.site_name }),
          primaryAction: { href: "/login", label: __('Sign in to participate') },
          secondaryAction: { href: "/login", label: __('Member sign in') },
          featureEyebrow: __('Alumni network'),
          featureTitle: __('Find people. Share knowledge. Stay connected.'),
          featureDescription: __('A focused place for people, stories, and the next chapter of your community.'),
          updatesEyebrow: __('From this Site'),
          updatesTitle: __('Latest updates'),
          updatesAction: { href: "/login", label: __('Sign in to participate') },
        }}
        site={site}
        surface={surface}
        areas={layoutAreas}
        viewerDisplayName={user?.display_name}
        rightRail={surface === "member" ? layoutAreas['member.right'] : undefined}
        postsState={
          <RemoteDataContainer
            data={posts.data}
            emptyDescription={__('Content published on this Site will appear here.')}
            emptyTitle={__('Nothing published yet')}
            error={posts.error}
            isEmpty={(data) => data.items.length === 0}
            isLoading={posts.isLoading}
            onRetry={() => posts.refetch()}
          >
            {() => null}
          </RemoteDataContainer>
        }
      />
    </SitePageChrome>
  );
}
