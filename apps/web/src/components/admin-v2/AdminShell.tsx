'use client';

import type { AdminEnvironment } from '@alumnicommons/api-client';
import {
  useAccessibleNetworks,
  useLogout,
} from '@alumnicommons/api-client';
import {
  Building2,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  FileText,
  Files,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Package,
  Plus,
  ShieldCheck,
  Settings as SettingsIcon,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  SiteLink as Link,
  useSiteHref,
} from '@/components/SitePathProvider';
import { crossSiteLoginURL, siteApplicationURL } from '@/lib/siteApplicationURL';
import {
  type AdminArea,
  type AdminDestination,
  networkAdminNavigation,
  platformAdminNavigation,
  siteAdminNavigation,
} from './adminNavigation';

const navigationIcons = {
  dashboard: LayoutDashboard,
  posts: FileText,
  pages: Files,
  media: Images,
  users: Users,
  modules: Boxes,
  settings: SettingsIcon,
  networks: Network,
  sites: Building2,
  packages: Package,
  roles: ShieldCheck,
  database: Database,
};

export function AdminShell({
  children,
  destination,
  area,
  environment,
}: {
  children: React.ReactNode;
  destination: AdminDestination;
  area: AdminArea;
  environment: AdminEnvironment;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [networksMenuOpened, setNetworksMenuOpened] = useState(false);
  const mobileNavigationRef = useRef<HTMLElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const siteHref = useSiteHref();
  const accessibleNetworks = useAccessibleNetworks({ enabled: networksMenuOpened });
  const logout = useLogout({
    onSuccess: () => window.location.assign(siteHref('/')),
  });
  const navigation = area === 'platform'
    ? platformAdminNavigation
    : area === 'network'
      ? networkAdminNavigation
      : siteAdminNavigation;
  const platformURL = environment.platform_url;
  const platformAdminHref = platformURL
    ? environment.site_url !== platformURL
      ? crossSiteLoginURL(platformURL, environment.site_url, '/admin/platform')
      : siteApplicationURL(platformURL, '/admin/platform')
    : '';
  const surfaceName = area === 'platform'
    ? `Platform Admin: ${environment.site_name}`
    : area === 'network'
      ? `Network Admin: ${environment.network_name}`
      : environment.site_name;
  const surfaceHref = area === 'platform'
    ? '/admin/platform'
    : area === 'network'
      ? '/admin/network'
      : '/admin';
  const destinationLabel = navigation.find((item) => item.destination === destination)?.label
    ?? 'Administration';

  useEffect(() => {
    document.title = `${destinationLabel} ‹ ${surfaceName}`;
  }, [destinationLabel, surfaceName]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const navigation = mobileNavigationRef.current;
    const menuButton = mobileMenuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    navigation?.querySelector<HTMLElement>('button')?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !navigation) {
        return;
      }
      const focusable = Array.from(
        navigation.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      menuButton?.focus();
    };
  }, [mobileOpen]);

  const sidebar = (mobile = false) => (
    <div className="flex h-full flex-col bg-[#1d2327] text-[#f0f0f1]">
      <nav className="flex-1 overflow-y-auto py-2" aria-label={`${area === 'platform' ? 'Platform' : area === 'network' ? 'Network' : 'Site'} administration`}>
        {navigation.map(({ destination: item, label, href, icon, section }) => {
          const Icon = navigationIcons[icon];
          const active = item === destination;
          return (
            <div key={href} className={section ? 'mt-2 border-t border-white/10 pt-2' : ''}>
              {section && (!collapsed || mobile) && (
                <p className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8c8f94] ${mobile ? '' : 'hidden lg:block'}`}>
                  {section}
                </p>
              )}
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                title={!mobile && collapsed ? label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center gap-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] ${
                  mobile ? 'min-h-11' : 'min-h-9'
                } ${
                  !mobile && collapsed
                    ? 'justify-center px-0'
                    : mobile
                      ? 'px-3'
                      : 'justify-center px-0 lg:justify-start lg:px-3'
                } ${
                  active
                    ? 'bg-[var(--teal-700)] text-white'
                    : 'text-[#f0f0f1] hover:bg-[#2c3338] hover:text-white'
                }`}
              >
                {active && (
                  <span
                    className="absolute right-0 top-1/2 size-0 -translate-y-1/2 border-y-[7px] border-r-[7px] border-y-transparent border-r-[var(--surface-2)]"
                    aria-hidden="true"
                  />
                )}
                <Icon className="shrink-0" size={18} aria-hidden="true" />
                <span
                  className={
                    !mobile && collapsed ? 'sr-only' : mobile ? '' : 'hidden lg:inline'
                  }
                >
                  {label}
                </span>
              </Link>
            </div>
          );
        })}
        {area === 'site' && (!collapsed || mobile) && (
          <div className="mt-2 border-t border-white/10 px-3 pt-2 text-[11px] leading-4 text-[#8c8f94]">
            <p className={mobile ? '' : 'hidden lg:block'}>Activated module menus will appear here.</p>
          </div>
        )}
      </nav>
      <button
        type="button"
        className={`hidden min-h-10 items-center gap-2.5 border-t border-white/10 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white lg:flex ${
          collapsed ? 'justify-center px-0' : 'px-3'
        }`}
        onClick={() => setCollapsed((current) => !current)}
        aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        aria-expanded={!collapsed}
      >
        {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        {!collapsed && <span>Collapse menu</span>}
      </button>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--surface-2)]">
      <a
        href="#admin-main"
        className="sr-only z-[60] bg-white px-3 py-2 text-sm text-[var(--teal-700)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to main content
      </a>
      <a
        href="#admin-toolbar"
        className="sr-only z-[60] bg-white px-3 py-2 text-sm text-[var(--teal-700)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to toolbar
      </a>
      <header id="admin-toolbar" tabIndex={-1} className="z-40 flex h-11 shrink-0 items-center bg-[#1d2327] text-[#f0f0f1] shadow-sm sm:h-8">
        <button
          ref={mobileMenuButtonRef}
          type="button"
          aria-label="Open navigation"
          aria-controls="mobile-admin-navigation"
          aria-expanded={mobileOpen}
          className="grid h-11 w-11 place-items-center hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 md:hidden"
          onClick={() => setMobileOpen(true)}
        >
          <Menu size={20} />
        </button>
        <a
          href={siteHref(surfaceHref)}
          className="flex h-11 items-center gap-2 px-3 text-sm font-semibold hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8"
        >
          <span className="grid size-6 place-items-center rounded-sm bg-[var(--teal-600)] text-[11px] font-bold text-white">
            {initials(environment.site_name)}
          </span>
          <span className="hidden max-w-72 truncate sm:inline">{surfaceName}</span>
        </a>
        <details
          className="group relative h-11 sm:h-8"
          name="admin-toolbar-menu"
          onKeyDown={closeDetailsOnEscape}
          onToggle={(event) => {
            if (event.currentTarget.open) setNetworksMenuOpened(true);
          }}
        >
          <summary
            aria-label="Networks you can access"
            className="flex h-11 cursor-pointer list-none items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3 [&::-webkit-details-marker]:hidden"
          >
            <Network size={15} />
            <span className="hidden sm:inline">My Networks</span>
          </summary>
          <div className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] py-2 text-[#f0f0f1] shadow-xl sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-80">
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-[#a7aaad]">
              Networks you can access
            </p>
            {accessibleNetworks.isLoading ? (
              <p className="px-3 py-2 text-xs text-[#c3c4c7]">Loading Networks…</p>
            ) : accessibleNetworks.error ? (
              <div className="px-3 py-2">
                <p className="text-xs text-red-300">Networks unavailable.</p>
                <button
                  type="button"
                  className="mt-1 text-xs text-[var(--teal-200)] hover:underline"
                  onClick={() => accessibleNetworks.refetch()}
                >
                  Try again
                </button>
              </div>
            ) : accessibleNetworks.data?.items.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#c3c4c7]">No active Networks.</p>
            ) : (
              <div className="max-h-80 overflow-y-auto">
                {accessibleNetworks.data?.items.map((network) =>
                  network.url ? (
                    <a
                      key={network.id}
                      href={
                        environment.site_url !== network.url
                          ? crossSiteLoginURL(network.url, environment.site_url, '/admin')
                          : siteApplicationURL(network.url, '/admin')
                      }
                      className="block px-3 py-2 hover:bg-[#1d2327] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)]"
                    >
                      <span className="block truncate text-xs font-semibold">{network.name}</span>
                      <span className="block truncate text-[11px] text-[#a7aaad]">
                        {network.primary_site_name || network.url}
                      </span>
                    </a>
                  ) : (
                    <span key={network.id} className="block px-3 py-2 text-xs text-[#a7aaad]">
                      {network.name} · no active primary Site
                    </span>
                  ),
                )}
              </div>
            )}
            <div className="mt-2 flex items-center gap-4 border-t border-white/10 px-3 pt-2">
              <Link href="/admin" className="text-xs text-[var(--teal-200)] hover:underline">
                Site Admin
              </Link>
              <Link href="/admin/network" className="text-xs text-[var(--teal-200)] hover:underline">
                Network Admin
              </Link>
              {environment.platform_admin && platformAdminHref && (
                <a href={platformAdminHref} className="text-xs text-[var(--teal-200)] hover:underline">
                  Platform Admin
                </a>
              )}
            </div>
          </div>
        </details>
        <Link
          href="/"
          className="hidden h-8 items-center gap-1.5 px-3 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white sm:flex"
        >
          <ExternalLink size={14} />
          View Site
        </Link>
        <Link
          href="/content"
          className="hidden h-8 items-center gap-1.5 px-3 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white md:flex"
        >
          <Plus size={15} />
          New post
        </Link>

        <details
          className="group relative ml-auto h-11 sm:h-8"
          name="admin-toolbar-menu"
          onKeyDown={closeDetailsOnEscape}
        >
          <summary className="flex h-11 cursor-pointer list-none items-center gap-2 px-2.5 text-xs text-[#f0f0f1] hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 [&::-webkit-details-marker]:hidden">
            <span className="hidden max-w-44 truncate sm:inline">
              Howdy, <strong>{environment.user.display_name}</strong>
            </span>
            <UserAvatar name={environment.user.display_name} />
          </summary>
          <div className="absolute right-0 top-11 z-50 w-72 border border-[#3c434a] bg-[#2c3338] p-3 text-[#f0f0f1] shadow-xl sm:top-8">
            <div className="flex gap-3">
              <UserAvatar name={environment.user.display_name} large />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{environment.user.display_name}</p>
                <p className="truncate text-xs text-[#c3c4c7]">{environment.user.email}</p>
                <p className="mt-1 text-xs text-[var(--teal-200)]">
                  {area === 'platform' ? 'Platform administrator' : area === 'network' ? 'Network administrator' : 'Administrator'}
                </p>
              </div>
            </div>
            <div className="mt-3 border-t border-white/10 pt-2">
              <button
                type="button"
                disabled={logout.isPending}
                className="flex w-full items-center gap-2 px-2 py-2 text-left text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white disabled:opacity-60"
                onClick={() => logout.mutate()}
              >
                <LogOut size={15} />
                {logout.isPending ? 'Signing out…' : 'Sign out'}
              </button>
              {logout.error && (
                <p className="px-2 pb-1 text-xs text-red-300" role="alert">
                  Sign out failed. Try again.
                </p>
              )}
            </div>
          </div>
        </details>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          className={`hidden shrink-0 transition-[width] duration-150 md:block ${
            collapsed ? 'w-9' : 'w-9 lg:w-40'
          }`}
        >
          {sidebar()}
        </aside>

        {mobileOpen && (
          <div className="fixed inset-x-0 bottom-0 top-11 z-50 md:hidden">
            <button
              aria-label="Close navigation"
              className="absolute inset-0 bg-slate-950/60"
              type="button"
              onClick={() => setMobileOpen(false)}
            />
            <aside
              ref={mobileNavigationRef}
              id="mobile-admin-navigation"
              aria-label="Mobile administration"
              aria-modal="true"
              role="dialog"
              className="relative h-full w-64 shadow-2xl"
            >
              <button
                type="button"
                aria-label="Close navigation"
                className="absolute right-1 top-1 z-10 grid h-11 w-11 place-items-center rounded-sm text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white"
                onClick={() => setMobileOpen(false)}
              >
                <X size={19} />
              </button>
              {sidebar(true)}
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          {children}
          <footer
            role="contentinfo"
            className="mt-auto px-5 py-3 text-xs text-[var(--text-secondary)]"
          >
            <p>Thank you for creating with {environment.site_name}.</p>
          </footer>
        </div>
      </div>
    </div>
  );
}

function UserAvatar({ name, large = false }: { name: string; large?: boolean }) {
  const value = initials(name);
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-sm bg-[var(--teal-600)] font-bold text-white ${
        large ? 'size-12 text-sm' : 'size-7 text-[10px]'
      }`}
      aria-label={`${name} avatar`}
      role="img"
    >
      {value}
    </span>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'S';
}

function closeDetailsOnEscape(event: React.KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || !event.currentTarget.open) {
    return;
  }
  event.preventDefault();
  event.currentTarget.open = false;
  event.currentTarget.querySelector<HTMLElement>('summary')?.focus();
}
