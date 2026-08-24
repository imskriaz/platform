import type { ReactNode } from 'react';
import { publicFormAdapter } from '@alumnicommons/ui';
import {
  SITE_THEME_SLOT_API_VERSION,
  type SiteThemeDefinition,
  type ThemeLink,
  type ThemeNavigationItem,
  type ThemePostSummary,
  type ThemeSite,
} from '@alumnicommons/ui/site-theme';
import { alumniCommonsThemeManifest } from './manifest.ts';
import { alumniCommonsBlockTheme } from './block-theme.tsx';

function Root({ children }: { children: ReactNode }) {
  return (
    <div
      className="site-theme-alumnicommons flex min-h-screen flex-col bg-slate-50 text-slate-950"
      data-site-theme={alumniCommonsThemeManifest.key}
    >
      {children}
    </div>
  );
}

function Header({ site, activePath, navigation, userDisplayName, notification, logoutPending, onLogout, Link }: {
  site: ThemeSite;
  activePath: string;
  navigation: readonly ThemeNavigationItem[];
  userDisplayName?: string;
  notification?: ReactNode;
  logoutPending: boolean;
  onLogout: () => void;
  Link: ThemeLink;
}) {
  const website = site.surface === 'website';
  return (
    <header className={`border-b border-slate-200 bg-white ${website ? '' : 'sticky top-0 z-40 bg-white/95 backdrop-blur'}`}>
      <div className={`mx-auto flex items-center gap-3 px-4 sm:px-6 ${website ? 'min-h-16 max-w-7xl sm:min-h-20' : 'h-16 max-w-6xl'}`}>
        <Link href="/" className="flex min-w-0 shrink items-center gap-2.5 font-bold text-slate-950">
          <span className={`grid shrink-0 place-items-center bg-teal-700 text-xs font-bold text-white ${website ? 'h-10 w-10 rounded-md' : 'h-9 w-9 rounded-xl'}`}>
            {initials(site.siteName)}
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-sm">{site.siteName}</strong>
            {website && <span className="hidden truncate text-[11px] font-normal text-slate-500 sm:block">{site.networkName}</span>}
          </span>
        </Link>
        <Navigation activePath={activePath} navigation={navigation} website={website} Link={Link} className="ml-3 hidden md:flex" />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {userDisplayName ? (
            <>
              {notification}
              {!website && (
                <span className="hidden items-center gap-2 sm:flex">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-600 text-[11px] font-bold text-white">{initials(userDisplayName)}</span>
                  <span className="hidden max-w-36 truncate text-xs font-semibold text-slate-700 lg:inline">{userDisplayName}</span>
                </span>
              )}
              <button className="inline-flex min-h-10 items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60" disabled={logoutPending} type="button" onClick={onLogout}>Sign out</button>
            </>
          ) : (
            <Link href="/login" className="inline-flex min-h-10 items-center rounded-md bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800">{website ? 'Member sign in' : 'Sign in'}</Link>
          )}
        </div>
      </div>
      <Navigation activePath={activePath} navigation={navigation} website={website} Link={Link} className="mx-auto flex max-w-7xl overflow-x-auto px-4 md:hidden" />
    </header>
  );
}

function Navigation({ activePath, navigation, website, Link, className }: {
  activePath: string;
  navigation: readonly ThemeNavigationItem[];
  website: boolean;
  Link: ThemeLink;
  className: string;
}) {
  return (
    <nav aria-label="Site navigation" className={`items-center gap-1 ${className}`}>
      {navigation.map((item) => {
        const active = item.href === activePath;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`shrink-0 border-b-2 px-3 py-3 text-xs font-semibold transition-colors md:py-5 ${website ? 'md:py-7' : ''} ${active ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-teal-800'}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Footer({ site }: { site: ThemeSite }) {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-slate-950 px-4 py-8 text-center text-xs text-slate-400">
      {site.siteName}
    </footer>
  );
}

function Home({ site, posts, postsState, Link }: {
  site: ThemeSite;
  posts: readonly ThemePostSummary[];
  postsState: ReactNode;
  Link: ThemeLink;
}) {
  const website = site.surface === 'website';
  return (
    <main>
      <section className={website ? 'border-b border-slate-200 bg-white' : 'bg-slate-50'}>
        <div className={`mx-auto px-4 sm:px-6 ${website ? 'grid max-w-7xl gap-10 py-16 lg:grid-cols-[1.3fr_0.7fr] lg:py-24' : 'max-w-6xl py-10'}`}>
          <div className={website ? '' : 'rounded-2xl bg-gradient-to-br from-slate-950 via-teal-950 to-teal-700 p-8 text-white shadow-sm sm:p-10'}>
            <p className={`text-xs font-bold uppercase tracking-[0.2em] ${website ? 'text-teal-700' : 'text-teal-300'}`}>{site.networkName}</p>
            <h1 className={`mt-4 max-w-3xl font-bold tracking-tight ${website ? 'text-4xl sm:text-6xl' : 'text-3xl sm:text-4xl'}`}>{site.siteName}</h1>
            <p className={`mt-5 max-w-2xl text-base leading-7 ${website ? 'text-slate-600' : 'text-teal-100/80'}`}>
              {website ? 'Knowledge, events, and community in one public home.' : `People and content for ${site.networkName}.`}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/content" className="inline-flex min-h-10 items-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">Read latest content</Link>
              <Link href="/directory" className={`inline-flex min-h-10 items-center rounded-md border px-4 py-2 text-sm font-semibold ${website ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50' : 'border-teal-300/50 text-white hover:bg-teal-900/50'}`}>Member directory</Link>
            </div>
          </div>
          {website && (
            <aside className="rounded-2xl bg-teal-950 p-7 text-white">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-300">Public website</p>
              <h2 className="mt-3 text-xl font-bold">Stay connected</h2>
              <p className="mt-3 text-sm leading-6 text-teal-100/75">Sign in to use the directory and other member features available on this Site.</p>
            </aside>
          )}
        </div>
      </section>
      <section className={`mx-auto w-full px-4 py-12 sm:px-6 ${website ? 'max-w-7xl' : 'max-w-6xl'}`}>
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">From this Site</p>
            <h2 className="mt-2 text-2xl font-bold">Latest updates</h2>
          </div>
          <Link href="/content" className="text-sm font-semibold text-teal-700 hover:text-teal-900">All content</Link>
        </div>
        {postsState}
        {posts.length > 0 && (
          <Collection>
            {posts.map((post) => <Card key={post.id} eyebrow={post.type} title={post.title} description={post.body} metadata={post.publishedLabel || post.status} />)}
          </Collection>
        )}
      </section>
    </main>
  );
}

function Page({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">{title}</h1>
          {description && <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </main>
  );
}

function Collection({ children }: { children: ReactNode }) {
  return <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

function Card({ eyebrow, title, description, metadata }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; metadata?: ReactNode }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {eyebrow && <div className="text-xs font-semibold uppercase tracking-wider text-teal-700">{eyebrow}</div>}
      <h2 className="mt-3 text-lg font-bold text-slate-950">{title}</h2>
      {description && <div className="mt-3 line-clamp-5 text-sm leading-6 text-slate-600">{description}</div>}
      {metadata && <div className="mt-4 text-xs text-slate-500">{metadata}</div>}
    </article>
  );
}

function Pagination({ label, previous, next }: { label: string; previous: ReactNode; next: ReactNode }) {
  return (
    <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-sm text-slate-600">
      <span className="mr-auto">{label}</span>
      {previous}
      {next}
    </nav>
  );
}

function Auth({ siteName, children }: { siteName: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-[var(--background)] lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.8fr)]">
      <aside className="relative hidden overflow-hidden bg-[var(--text-primary)] px-10 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-16" aria-hidden="true">
        <div className="relative z-10 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[var(--accent)] text-sm font-bold">AC</span>
          <span className="text-sm font-semibold tracking-wide">AlumniCommons</span>
        </div>
        <div className="relative z-10 max-w-md pb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-200)]">Member access</p>
          <h2 className="mt-4 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">Stay connected to your community.</h2>
          <p className="mt-5 max-w-sm text-sm leading-6 text-slate-300">One secure sign-in for your member profile, directory, and site tools.</p>
          <p className="mt-8 text-xs text-slate-400">{siteName}</p>
        </div>
        <div className="absolute -right-28 -top-24 size-80 rounded-full bg-[var(--teal-700)]/40" />
        <div className="absolute -bottom-36 -left-20 size-80 rounded-full border-[48px] border-[var(--teal-800)]/50" />
      </aside>
      <section className="flex min-h-screen items-start justify-center bg-[var(--surface)] px-4 py-6 sm:px-10 sm:py-10 lg:items-center" aria-label={`Sign in to ${siteName}`}>
        <div className="w-full max-w-[420px]">
          <div className="mb-7 flex items-center gap-3 border-b border-[var(--border)] pb-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--accent)] text-sm font-bold text-white" aria-hidden="true">
              {initials(siteName)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Member sign in</p>
              <p className="mt-0.5 truncate text-base font-semibold text-[var(--text-primary)]">{siteName}</p>
            </div>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

function initials(value: string): string {
  return value.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'AC';
}

export const alumniCommonsSiteTheme: SiteThemeDefinition = Object.freeze({
  key: alumniCommonsThemeManifest.key,
  slotApiVersion: SITE_THEME_SLOT_API_VERSION,
  blockTheme: alumniCommonsBlockTheme,
  formAdapter: publicFormAdapter,
  Root,
  Header,
  Footer,
  Home,
  Page,
  Collection,
  Card,
  Pagination,
  Auth,
});
