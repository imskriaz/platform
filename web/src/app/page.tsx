"use client";

import { usePosts } from "@platform/api-client";
import {
  ErrorState,
  RemoteDataContainer,
  ThemeWidgetArea,
} from "@platform/ui";
import { SitePageChrome, useSitePresentation } from "@/components/SiteChrome";
import { SiteLink as Link, useSiteHref } from "@/components/SitePathProvider";
import { formatMediumDate } from "@/lib/dateFormat";

export default function HomePage() {
  const siteHref = useSiteHref();
  const { info, presentation, session, site, surface, navigation, theme, widgetRegistry, locale, __ } =
    useSitePresentation();
  const posts = usePosts({ limit: presentation.data?.posts_per_page ?? 10, offset: 0, locale });

  if (info.isLoading || presentation.isLoading) {
    return (
      <main
        className="grid min-h-screen place-items-center bg-slate-50 px-6"
        aria-busy="true"
      >
        <div className="w-full max-w-6xl space-y-5" role="status">
          <div className="h-8 w-52 animate-pulse rounded bg-slate-200" />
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
    publishedLabel: post.published_at ? formatMediumDate(post.published_at, "") : "",
  }));

  if (presentation.data?.homepage_mode === 'page' && presentation.data.homepage_post) {
    return (
      <SitePageChrome>
        <theme.Page title={presentation.data.homepage_post.title}>
          <div className="whitespace-pre-wrap">{presentation.data.homepage_post.body_markdown}</div>
        </theme.Page>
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
        viewerDisplayName={user?.display_name}
        rightRail={
          surface === "member" ? (
            <>
              {theme.widgetAreas.some(({ id }) => id === "member.right") && (
                <div data-widget-area="member.right">
                  <ThemeWidgetArea
                    context={{ path: "/", siteHref, site, surface }}
                    registry={widgetRegistry}
                    sidebarId="member.right"
                  />
                </div>
              )}
            </>
          ) : undefined
        }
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
