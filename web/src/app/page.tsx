'use client';

import { useApiInfo, useAuthSession, useLogout, usePosts } from '@alumnicommons/api-client';
import { ErrorState, RemoteDataContainer } from '@alumnicommons/ui';
import { PublicSiteHeader } from '@/components/PublicSiteChrome';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { useSiteTheme } from '@/themes/useSiteTheme';

export default function HomePage() {
  const info = useApiInfo();
  const session = useAuthSession();
  const logout = useLogout();
  const posts = usePosts({ limit: 6, offset: 0 });
  const theme = useSiteTheme();

  if (info.isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 px-6" aria-busy="true">
        <div className="w-full max-w-6xl space-y-5" role="status">
          <div className="h-8 w-52 animate-pulse rounded bg-slate-200" />
          <div className="h-52 animate-pulse rounded-2xl bg-slate-200" />
          <span className="sr-only">Loading Site…</span>
        </div>
      </main>
    );
  }

  if (info.error || !info.data) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <ErrorState title="Site unavailable" onRetry={() => info.refetch()} />
      </div>
    );
  }

  const site = {
    networkName: info.data.network_name,
    siteName: info.data.site_name,
    surface: info.data.surface,
  } as const;
  const user = session.data?.authenticated ? session.data.user : undefined;
  const summaries = (posts.data?.items ?? []).map((post) => ({
    id: post.id,
    title: post.title,
    body: post.body_markdown,
    type: post.post_type,
    status: post.status,
    slug: post.slug,
    publishedLabel: post.published_at ? formatDate(post.published_at) : '',
  }));

  return (
    <theme.Root>
      <PublicSiteHeader
        activePath="/"
        networkName={site.networkName}
        siteName={site.siteName}
        surface={site.surface}
        userDisplayName={user?.display_name}
        logoutPending={logout.isPending}
        onLogout={() => logout.mutate()}
      />
      <theme.Home
        Link={Link}
        posts={summaries}
        site={site}
        postsState={(
          <RemoteDataContainer
            data={posts.data}
            emptyDescription="Content published on this Site will appear here."
            emptyTitle="Nothing published yet"
            error={posts.error}
            isEmpty={(data) => data.items.length === 0}
            isLoading={posts.isLoading}
            onRetry={() => posts.refetch()}
          >
            {() => null}
          </RemoteDataContainer>
        )}
      />
      {logout.error && (
        <p className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-lg" role="alert">
          We could not sign you out. Please try again.
        </p>
      )}
      <theme.Footer site={site} />
    </theme.Root>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}
