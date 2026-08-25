"use client";

import { usePosts } from "@alumnicommons/api-client";
import {
  ErrorState,
  RemoteDataContainer,
  ThemeWidgetArea,
} from "@alumnicommons/ui";
import { Bell, Network, UsersRound } from "lucide-react";
import { SitePageChrome, useSitePresentation } from "@/components/SiteChrome";
import { SiteLink as Link, useSiteHref } from "@/components/SitePathProvider";
import { siteExtensionRegistry } from "@/extensions/registry";

export default function HomePage() {
  const posts = usePosts({ limit: 6, offset: 0 });
  const siteHref = useSiteHref();
  const { info, session, site, surface, navigation, theme } =
    useSitePresentation();

  if (info.isLoading) {
    return (
      <main
        className="grid min-h-screen place-items-center bg-slate-50 px-6"
        aria-busy="true"
      >
        <div className="w-full max-w-6xl space-y-5" role="status">
          <div className="h-8 w-52 animate-pulse rounded bg-slate-200" />
          <div className="h-52 animate-pulse rounded-2xl bg-slate-200" />
          <span className="sr-only">Loading Site…</span>
        </div>
      </main>
    );
  }

  if (info.error || !info.data || !site) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <ErrorState title="Site unavailable" onRetry={() => info.refetch()} />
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
    publishedLabel: post.published_at ? formatDate(post.published_at) : "",
  }));

  return (
    <SitePageChrome>
      <theme.Home
        Link={Link}
        navigation={navigation}
        posts={summaries}
        publicContent={{
          eyebrow: info.data.network_name,
          title: "A stronger alumni community starts here.",
          description: `Reconnect with people, follow association updates, and take part in the life of ${info.data.site_name}.`,
          primaryAction: { href: "/register", label: "Join the community" },
          secondaryAction: { href: "/content", label: "Explore updates" },
          featureEyebrow: "Alumni network",
          featureTitle: "Find people. Share knowledge. Stay connected.",
          featureDescription:
            "A focused place for people, stories, and the next chapter of your community.",
          updatesEyebrow: "From this Site",
          updatesTitle: "Latest updates",
          updatesAction: { href: "/content", label: "View all" },
        }}
        site={site}
        surface={surface}
        viewerDisplayName={user?.display_name}
        rightRail={
          surface === "member" ? (
            <>
              <CoreImportantRail />
              {theme.widgetAreas.some(({ id }) => id === "member.right") && (
                <ThemeWidgetArea
                  context={{ path: "/", siteHref, site, surface }}
                  registry={siteExtensionRegistry}
                  sidebarId="member.right"
                />
              )}
            </>
          ) : undefined
        }
        postsState={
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
        }
      />
    </SitePageChrome>
  );
}

function CoreImportantRail() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="text-sm font-bold">Important</h2>
      <div className="mt-2 divide-y divide-slate-100">
        <ImportantRailLink
          href="/notifications"
          label="Notifications"
          detail="Review recent activity"
          icon={<Bell />}
        />
        <ImportantRailLink
          href="/directory"
          label="People"
          detail="Explore the member directory"
          icon={<UsersRound />}
        />
        <ImportantRailLink
          href="/content"
          label="Posts"
          detail="Read Site updates"
          icon={<Network />}
        />
      </div>
    </section>
  );
}

function ImportantRailLink({
  href,
  label,
  detail,
  icon,
}: {
  href: string;
  label: string;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <Link href={href} className="flex gap-3 py-3 first:pt-1 last:pb-0">
      <span className="mt-0.5 size-4 shrink-0 text-[#0a66c2]">{icon}</span>
      <span>
        <strong className="block text-sm">{label}</strong>
        <span className="block text-xs leading-5 text-slate-500">{detail}</span>
      </span>
    </Link>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}
