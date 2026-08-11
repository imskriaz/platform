'use client';

import { SiteLink as Link } from '@/components/SitePathProvider';
import { ArrowRight, LogOut, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import { useApiInfo, useAuthSession, useLogout, usePosts } from '@alumnicommons/api-client';

export default function HomePage() {
  const info = useApiInfo();
  const session = useAuthSession();
  const logout = useLogout();
  const posts = usePosts({ limit: 6, offset: 0 });

  const networkName = info.data?.network_name ?? '';
  const siteName = info.data?.site_name ?? '';
  const user = session.data?.authenticated ? session.data.user : undefined;

  if (info.isLoading) {
    return null;
  }

  if (info.error || !info.data) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <ErrorState
          title="Site unavailable"
          onRetry={() => info.refetch()}
        />
      </div>
    );
  }

  if (info.data.surface === 'website') {
    return (
      <WebsiteHome
        networkName={networkName}
        siteName={siteName}
        posts={posts}
        userDisplayName={user?.display_name}
        onLogout={() => logout.mutate()}
        logoutPending={logout.isPending}
        logoutFailed={Boolean(logout.error)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-bold text-slate-950">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-600 text-xs font-bold text-white">AC</span>
            <span className="hidden sm:inline">AlumniCommons</span>
          </Link>
          <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Site navigation">
            <Link href="/directory" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Members</Link>
            <Link href="/content" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Content</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {user ? (
              <>
                <span className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-600 text-xs font-bold text-white">
                    {initials(user.display_name)}
                  </span>
                  <span className="hidden text-xs font-semibold text-slate-700 sm:inline">{user.display_name}</span>
                </span>
                <Button variant="outline" size="sm" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  <LogOut size={14} className="mr-1.5" />Sign out
                </Button>
              </>
            ) : (
              <Button asChild size="sm">
                <Link href="/login">Sign in</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      {logout.error && (
        <p
          className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-6xl rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          role="alert"
        >
          We could not sign you out. Please try again.
        </p>
      )}

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 via-teal-950 to-teal-700 p-8 text-white shadow-sm sm:p-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-300">{networkName}</p>
          <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">{siteName}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-teal-100/80">
            The member home for {networkName}: people and content for this network.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild size="sm" className="bg-white text-slate-900 hover:bg-teal-50">
              <Link href="/directory">
                <Users size={14} className="mr-1.5" />Browse the directory
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="border-teal-300/40 text-teal-50 hover:bg-teal-900/40">
              <Link href="/content">
                Network content<ArrowRight size={14} className="ml-1.5" />
              </Link>
            </Button>
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-950">Latest from this site</h2>
              <p className="mt-1 text-sm text-slate-500">Published by the {networkName} team.</p>
            </div>
            <Link href="/content" className="text-xs font-semibold text-teal-700 hover:text-teal-900">All content</Link>
          </div>
          <RemoteDataContainer
            isLoading={posts.isLoading}
            error={posts.error}
            data={posts.data}
            isEmpty={(data) => data.items.length === 0}
            emptyTitle="Nothing published yet"
            emptyDescription="Content published on this site will appear here."
            onRetry={() => posts.refetch()}
          >
            {(data) => (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {data.items.map((post) => (
                  <Card key={post.id} className="flex h-full flex-col justify-between border-slate-200 shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="border-slate-300 bg-white font-mono text-xs capitalize">{post.post_type}</Badge>
                        <Badge variant="secondary" className="text-xs capitalize">{post.status}</Badge>
                      </div>
                      <CardTitle className="mt-2 text-lg font-bold text-slate-900">{post.title}</CardTitle>
                      <CardDescription className="font-mono text-xs text-teal-700">/{post.slug}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="line-clamp-4 whitespace-pre-wrap text-sm text-slate-600">{post.body_markdown}</p>
                      <p className="mt-4 text-xs text-slate-400">
                        {post.published_at ? formatDate(post.published_at) : 'Site team'}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </RemoteDataContainer>
        </section>
      </main>
    </div>
  );
}

function WebsiteHome({
  networkName,
  siteName,
  posts,
  userDisplayName,
  onLogout,
  logoutPending,
  logoutFailed,
}: {
  networkName: string;
  siteName: string;
  posts: ReturnType<typeof usePosts>;
  userDisplayName?: string;
  onLogout: () => void;
  logoutPending: boolean;
  logoutFailed: boolean;
}) {
  return (
    <div className="min-h-screen bg-white text-slate-950">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center gap-5 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-md bg-teal-700 text-xs font-bold text-white">
              AC
            </span>
            <span>
              <strong className="block text-sm">{siteName}</strong>
              <span className="block text-[11px] text-slate-500">{networkName}</span>
            </span>
          </Link>
          <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Public website navigation">
            <Link href="/" className="border-b-2 border-teal-700 px-3 py-7 text-xs font-semibold text-teal-800">Home</Link>
            <Link href="/content" className="px-3 py-7 text-xs font-semibold text-slate-600 hover:text-teal-800">News &amp; stories</Link>
            <Link href="/directory" className="px-3 py-7 text-xs font-semibold text-slate-600 hover:text-teal-800">Directory</Link>
          </nav>
          {userDisplayName ? (
            <Button variant="outline" size="sm" onClick={onLogout} disabled={logoutPending}>
              Sign out
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link href="/login">Member sign in</Link>
            </Button>
          )}
        </div>
      </header>

      <main>
        <section className="border-b border-slate-200 bg-slate-50">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.3fr_0.7fr] lg:py-24">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">
                Welcome to {networkName}
              </p>
              <h1 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
                Knowledge, events, and community in one public home.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600">
                Explore public news and resources published by {siteName}, then sign in for the member directory.
              </p>
              <div className="mt-8 flex gap-3">
                <Button asChild>
                  <Link href="/content">
                    Read latest news
                    <ArrowRight size={15} className="ml-2" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/directory">Member directory</Link>
                </Button>
              </div>
            </div>
            <aside className="rounded-2xl bg-teal-950 p-7 text-white">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-300">
                Public website
              </p>
              <h2 className="mt-3 text-xl font-bold">Stay connected</h2>
              <p className="mt-3 text-sm leading-6 text-teal-100/75">
                This site publishes public information. Member networking is available only on the
                network&apos;s designated primary site.
              </p>
            </aside>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">From the newsroom</p>
            <h2 className="mt-2 text-2xl font-bold">Latest updates</h2>
          </div>
          <RemoteDataContainer
            isLoading={posts.isLoading}
            error={posts.error}
            data={posts.data}
            isEmpty={(data) => data.items.length === 0}
            emptyTitle="No public stories yet"
            emptyDescription="Published news and blog posts will appear here."
            onRetry={() => posts.refetch()}
          >
            {(data) => (
              <div className="grid gap-5 md:grid-cols-3">
                {data.items.map((post) => (
                  <article key={post.id} className="rounded-xl border border-slate-200 p-5">
                    <Badge variant="outline" className="capitalize">
                      {post.post_type}
                    </Badge>
                    <h3 className="mt-4 text-lg font-bold">{post.title}</h3>
                    <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">
                      {post.body_markdown}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </RemoteDataContainer>
        </section>
      </main>
      {logoutFailed && (
        <p
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-lg"
          role="alert"
        >
          We could not sign you out. Please try again.
        </p>
      )}
      <footer className="border-t border-slate-200 bg-slate-950 px-4 py-8 text-center text-xs text-slate-400">
        {siteName} · Powered by AlumniCommons
      </footer>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}
