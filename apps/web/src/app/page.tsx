'use client';

import Link from 'next/link';
import { ArrowRight, LogOut, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import { useApiInfo, useAuthSession, useLogout, usePosts } from '@alumnicommons/api-client';

export default function HomePage() {
  const info = useApiInfo();
  const session = useAuthSession();
  const logout = useLogout();
  const posts = usePosts();

  const tenantName = info.data?.tenant_name ?? '';
  const siteName = info.data?.site_name ?? '';
  const account = session.data?.authenticated ? session.data.account : undefined;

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
            {account ? (
              <>
                <Link href="/settings/profile" className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-600 text-xs font-bold text-white">
                    {initials(account.display_name)}
                  </span>
                  <span className="hidden text-xs font-semibold text-slate-700 sm:inline">{account.display_name}</span>
                </Link>
                <Button variant="outline" size="sm" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  <LogOut size={14} className="mr-1.5" />Sign out
                </Button>
              </>
            ) : (
              <Link href="/login"><Button size="sm">Sign in</Button></Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 via-teal-950 to-teal-700 p-8 text-white shadow-sm sm:p-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-teal-300">{tenantName}</p>
          <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">{siteName}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-teal-100/80">
            The member home for {tenantName}: people, content, and spaces for this network.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/directory">
              <Button size="sm" className="bg-white text-slate-900 hover:bg-teal-50">
                <Users size={14} className="mr-1.5" />Browse the directory
              </Button>
            </Link>
            <Link href="/content">
              <Button size="sm" variant="outline" className="border-teal-300/40 text-teal-50 hover:bg-teal-900/40">
                Network content<ArrowRight size={14} className="ml-1.5" />
              </Button>
            </Link>
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-950">Latest from this site</h2>
              <p className="mt-1 text-sm text-slate-500">Published by the {tenantName} team.</p>
            </div>
            <Link href="/content" className="text-xs font-semibold text-teal-700 hover:text-teal-900">All content</Link>
          </div>
          <RemoteDataContainer
            isLoading={posts.isLoading}
            error={posts.error}
            data={posts.data}
            isEmpty={(data) => data.length === 0}
            emptyTitle="Nothing published yet"
            emptyDescription="Content published on this site will appear here."
            onRetry={() => posts.refetch()}
          >
            {(data) => (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {data.map((post) => (
                  <Card key={post.id} className="flex h-full flex-col justify-between border-slate-200 shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="border-slate-300 bg-white font-mono text-xs capitalize">{post.type_key}</Badge>
                        <Badge variant="secondary" className="text-xs capitalize">{post.status}</Badge>
                      </div>
                      <CardTitle className="mt-2 text-lg font-bold text-slate-900">{post.title}</CardTitle>
                      <CardDescription className="font-mono text-xs text-teal-700">/{post.slug}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="line-clamp-4 whitespace-pre-wrap text-sm text-slate-600">{post.body_markdown}</p>
                      <p className="mt-4 text-xs text-slate-400">
                        {post.author ? `By ${post.author}` : 'Site team'}{post.published_at ? ` · ${formatDate(post.published_at)}` : ''}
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
