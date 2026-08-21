'use client';

import { LogOut } from 'lucide-react';
import { useApiInfo, useAuthSession, useLogout } from '@alumnicommons/api-client';
import { Button, cn } from '@alumnicommons/ui';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';

type PublicPath = '/' | '/content' | '/directory' | '/notifications';

const memberLinks: ReadonlyArray<{ href: PublicPath; label: string }> = [
  { href: '/', label: 'Home' },
  { href: '/directory', label: 'Members' },
  { href: '/content', label: 'Content' },
];

const websiteLinks: ReadonlyArray<{ href: PublicPath; label: string }> = [
  { href: '/', label: 'Home' },
  { href: '/content', label: 'News & stories' },
  { href: '/directory', label: 'Directory' },
];

export function PublicSiteHeader({
  activePath,
  networkName,
  siteName,
  surface,
  userDisplayName,
  logoutPending,
  onLogout,
}: {
  activePath: PublicPath;
  networkName: string;
  siteName: string;
  surface: 'member' | 'website';
  userDisplayName?: string;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const links = surface === 'website' ? websiteLinks : memberLinks;
  const website = surface === 'website';

  return (
    <header className={cn('border-b border-slate-200 bg-white', !website && 'sticky top-0 z-40 bg-white/95 backdrop-blur')}>
      <div className={cn('mx-auto flex items-center gap-3 px-4 sm:px-6', website ? 'min-h-16 max-w-7xl sm:min-h-20' : 'h-16 max-w-6xl')}>
        <Link href="/" className="flex min-w-0 shrink items-center gap-2.5 font-bold text-slate-950">
          <span className={cn('grid shrink-0 place-items-center bg-teal-700 text-xs font-bold text-white', website ? 'h-10 w-10 rounded-md' : 'h-9 w-9 rounded-xl')}>
            {initials(siteName)}
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-sm">{siteName}</strong>
            {website && <span className="hidden truncate text-[11px] font-normal text-slate-500 sm:block">{networkName}</span>}
          </span>
        </Link>

        <PublicNavigation activePath={activePath} links={links} website={website} className="ml-3 hidden md:flex" />

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {userDisplayName ? (
            <>
              <NotificationCenter />
              {!website && (
                <span className="hidden items-center gap-2 sm:flex">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-600 text-[11px] font-bold text-white">
                    {initials(userDisplayName)}
                  </span>
                  <span className="hidden max-w-36 truncate text-xs font-semibold text-slate-700 lg:inline">{userDisplayName}</span>
                </span>
              )}
              <Button variant="outline" size="sm" onClick={onLogout} disabled={logoutPending}>
                {!website && <LogOut aria-hidden="true" size={14} className="mr-1.5" />}
                Sign out
              </Button>
            </>
          ) : (
            <Button asChild size="sm">
              <Link href="/login">{website ? 'Member sign in' : 'Sign in'}</Link>
            </Button>
          )}
        </div>
      </div>

      <PublicNavigation
        activePath={activePath}
        links={links}
        website={website}
        className="mx-auto flex max-w-7xl overflow-x-auto px-4 md:hidden"
      />
    </header>
  );
}

export function PublicPageChrome({
  activePath,
  children,
}: {
  activePath: Exclude<PublicPath, '/'>;
  children: React.ReactNode;
}) {
  const info = useApiInfo();
  const session = useAuthSession();
  const logout = useLogout();
  const user = session.data?.authenticated ? session.data.user : undefined;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      {info.data && (
        <PublicSiteHeader
          activePath={activePath}
          networkName={info.data.network_name}
          siteName={info.data.site_name}
          surface={info.data.surface}
          userDisplayName={user?.display_name}
          logoutPending={logout.isPending}
          onLogout={() => logout.mutate()}
        />
      )}
      {children}
      {logout.error && (
        <p
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-lg"
          role="alert"
        >
          We could not sign you out. Please try again.
        </p>
      )}
    </div>
  );
}

function PublicNavigation({
  activePath,
  className,
  links,
  website,
}: {
  activePath: PublicPath;
  className?: string;
  links: ReadonlyArray<{ href: PublicPath; label: string }>;
  website: boolean;
}) {
  return (
    <nav className={cn('items-center gap-1', className)} aria-label="Site navigation">
      {links.map((link) => {
        const active = link.href === activePath;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'shrink-0 border-b-2 px-3 py-3 text-xs font-semibold transition-colors md:py-5',
              website && 'md:py-7',
              active
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-teal-800',
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'AC';
}
