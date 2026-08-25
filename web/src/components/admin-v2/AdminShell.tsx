'use client';

/* eslint-disable @next/next/no-img-element -- Canonical Site icons can be served by any configured tenant host. */

import type { AdminEnvironment } from '@alumnicommons/api-client';
import {
  useAdminPackage,
  useAdminPostTypes,
  useAccessibleNetworks,
  useActiveLanguages,
  useLogout,
} from '@alumnicommons/api-client';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  Files,
  Globe2,
  Images,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Network,
  Package,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Settings as SettingsIcon,
  Users,
  X,
} from 'lucide-react';
import { ThemeRegion } from '@alumnicommons/ui';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  SiteLink as Link,
  useSiteHref,
} from '@/components/SitePathProvider';
import {
  type AdminArea,
  type AdminDestination,
  createPlatformAdminNavigation,
  createSiteAdminNavigation,
  createNetworkAdminNavigation,
  groupAdminNavigation,
  navigationDestinationLabel,
  navigationItemIsActive,
} from './adminNavigation';
import {
  adminSiteTarget,
  isPlatformNetwork,
  rootSiteForNetwork,
  siteIconTarget,
} from './adminToolbarModel';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { siteExtensionRegistry } from '@/extensions/registry';
import { adminLanguageHref, selectedAdminLanguage } from './adminLanguageContext';

const navigationIcons = {
  dashboard: LayoutDashboard,
  posts: FileText,
  pages: Files,
  forms: ListChecks,
  media: Images,
  customiser: Palette,
  users: Users,
  'member-types': Users,
  memberships: ShieldCheck,
  settings: SettingsIcon,
  networks: Network,
  sites: Building2,
  packages: Package,
  roles: ShieldCheck,
  database: Database,
};

type ToolbarMenu = 'networks' | 'search' | 'languages' | 'notifications' | 'account';

export function AdminShell({
  children,
  destination,
  area,
  environment,
  postType,
  profileEnabled,
  membershipsEnabled,
}: {
  children: React.ReactNode;
  destination: AdminDestination;
  area: AdminArea;
  environment: AdminEnvironment;
  postType?: string;
  profileEnabled: boolean;
  membershipsEnabled: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [networksMenuOpened, setNetworksMenuOpened] = useState(false);
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenu | null>(null);
  const [activeNetworkID, setActiveNetworkID] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const mobileNavigationRef = useRef<HTMLElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const toolbarCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const siteHref = useSiteHref();
  const pathname = usePathname();
  const searchParameters = useSearchParams();
  const accessibleNetworks = useAccessibleNetworks({ enabled: networksMenuOpened });
  const activeLanguages = useActiveLanguages({ retry: false });
  const postTypes = useAdminPostTypes({ enabled: area === 'site' });
  const formsPackage = useAdminPackage(
    'forms',
    { scope_type: 'site' },
    { enabled: area === 'site', retry: false },
  );
  const logout = useLogout({
    onSuccess: () => window.location.assign(siteHref('/')),
  });
  const navigation = useMemo(() => area === 'platform'
    ? createPlatformAdminNavigation(profileEnabled)
    : area === 'network'
      ? createNetworkAdminNavigation(profileEnabled, membershipsEnabled)
      : createSiteAdminNavigation(
          postTypes.data?.items ?? [],
          formsPackage.data?.effective_state === 'enabled' ? ['forms'] : [],
        ), [area, formsPackage.data?.effective_state, membershipsEnabled, postTypes.data?.items, profileEnabled]);
  const navigationGroups = useMemo(() => groupAdminNavigation(navigation), [navigation]);
  const surfaceName = area === 'network'
    ? environment.network_name
    : environment.site_name;
  const surfaceHref = area === 'platform'
    ? '/admin/platform'
    : area === 'network'
      ? '/admin/network'
      : '/admin';
  const toolbarSurfaceName = area === 'network'
    ? environment.network_name
    : environment.site_name;
  const destinationLabel = navigationDestinationLabel(navigation, destination, postType)
    ?? 'Administration';
  const toolbarNetworks = accessibleNetworks.data?.items;
  const toolbarLanguages = activeLanguages.data ?? [];
  const activeLanguage = selectedAdminLanguage(
    toolbarLanguages,
    searchParameters.get('language'),
  );
  const siteIconURL = siteIconTarget(environment.site_url, environment.site_icon_url);
  const searchDestinations = useMemo(() => {
    const unique = new Map<string, { href: string; label: string }>();
    for (const item of navigation) {
      unique.set(item.href, { href: item.href, label: item.label });
      for (const child of item.submenu ?? []) {
        unique.set(child.href, { href: child.href, label: child.label });
      }
    }
    const query = searchQuery.trim().toLocaleLowerCase();
    return [...unique.values()].filter((item) => item.label.toLocaleLowerCase().includes(query));
  }, [navigation, searchQuery]);

  const cancelToolbarClose = () => {
    if (toolbarCloseTimerRef.current) {
      clearTimeout(toolbarCloseTimerRef.current);
      toolbarCloseTimerRef.current = null;
    }
  };

  const openToolbarMenu = (menu: ToolbarMenu) => {
    cancelToolbarClose();
    setToolbarMenu(menu);
    if (menu === 'networks') {
      setNetworksMenuOpened(true);
    }
  };

  const toggleToolbarMenu = (menu: ToolbarMenu) => {
    cancelToolbarClose();
    setToolbarMenu((current) => current === menu ? null : menu);
    if (menu === 'networks') setNetworksMenuOpened(true);
    setActiveNetworkID(null);
  };

  const closeToolbarMenu = () => {
    cancelToolbarClose();
    setToolbarMenu(null);
    setActiveNetworkID(null);
  };

  const scheduleToolbarClose = () => {
    cancelToolbarClose();
    toolbarCloseTimerRef.current = setTimeout(closeToolbarMenu, 140);
  };

  const toolbarMenuEvents = (menu: ToolbarMenu) => ({
    onMouseEnter: () => openToolbarMenu(menu),
    onMouseLeave: scheduleToolbarClose,
    onFocusCapture: (event: React.FocusEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).matches(':focus-visible')) openToolbarMenu(menu);
    },
    onBlurCapture: (event: React.FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        scheduleToolbarClose();
      }
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape' || toolbarMenu !== menu) {
        return;
      }
      event.preventDefault();
      closeToolbarMenu();
      event.currentTarget.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
    },
  });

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

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (
        toolbarMenu
        && !toolbarRef.current?.contains(event.target as Node)
        && !(event.target instanceof Element && event.target.closest('[data-notification-popover]'))
      ) {
        setToolbarMenu(null);
        setActiveNetworkID(null);
      }
    };
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        setToolbarMenu('search');
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleShortcut);
      if (toolbarCloseTimerRef.current) {
        clearTimeout(toolbarCloseTimerRef.current);
      }
    };
  }, [toolbarMenu]);

  useEffect(() => {
    if (toolbarMenu === 'search') {
      searchInputRef.current?.focus();
    }
  }, [toolbarMenu]);

  const sidebar = (mobile = false) => (
    <div className="flex h-full flex-col bg-[#1d2327] text-[#f0f0f1]">
      <nav className="flex-1 overflow-y-auto py-2" aria-label={`${area === 'platform' ? 'Platform' : area === 'network' ? 'Network' : 'Site'} administration`}>
        {navigationGroups.map((group, groupIndex) => {
          const groupActive = group.items.some((item) => navigationItemIsActive(item, destination, postType));
          const groupOpen = !group.label || collapsed || expandedSections[group.label] !== false || groupActive;
          return (
            <div key={group.label ?? `ungrouped-${groupIndex}`} className={groupIndex === 0 ? '' : 'mt-1 border-t border-white/10 pt-1'}>
              {group.label && !collapsed && (
                <button
                  type="button"
                  className={`flex min-h-8 w-full items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] ${mobile ? '' : 'hidden lg:flex'} ${groupActive ? 'text-white' : 'text-[#a7aaad] hover:text-white'}`}
                  aria-expanded={groupOpen}
                  onClick={() => setExpandedSections((current) => ({ ...current, [group.label!]: !groupOpen }))}
                >
                  <span>{group.label}</span>
                  <ChevronRight className={`transition-transform ${groupOpen ? 'rotate-90' : ''}`} size={14} aria-hidden="true" />
                </button>
              )}
              {groupOpen && group.items.map((navigationItem) => {
                const { label, href, icon, submenu } = navigationItem;
                const Icon = navigationIcons[icon];
                const active = navigationItemIsActive(navigationItem, destination, postType);
                return (
                  <div key={href}>
                    <Link
                      href={href}
                      prefetch={false}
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
                    {active && submenu && (!collapsed || mobile) && (
                      <div className={mobile ? '' : 'hidden lg:block'}>
                        {submenu.map((child) => {
                          const childPath = siteHref(child.href.split('?')[0] ?? child.href);
                          const childCurrent = pathname === childPath || pathname === `${childPath}/`;
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              prefetch={false}
                              aria-current={childCurrent ? 'page' : undefined}
                              onClick={() => setMobileOpen(false)}
                              className={`flex min-h-7 items-center bg-[#2c3338] py-1 pl-10 pr-3 text-xs text-white hover:text-[var(--teal-200)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] ${childCurrent ? 'font-semibold' : 'font-normal'}`}
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>
      {!mobile && (
        <button
          type="button"
          className={`hidden min-h-9 w-full shrink-0 items-center gap-2.5 border-t border-white/10 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white lg:flex ${
            collapsed ? 'justify-center px-0' : 'px-3'
          }`}
          onClick={() => setCollapsed((current) => !current)}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          {!collapsed && <span>Collapse menu</span>}
        </button>
      )}
    </div>
  );

  return (
    <div className="admin-shell flex h-full min-h-0 flex-col bg-[var(--surface-2)]">
      <ThemeRegion
        context={{
          area,
          path: pathname,
          siteHref,
          site: { networkName: environment.network_name, siteName: environment.site_name },
          surface: 'admin',
        }}
        registry={siteExtensionRegistry}
        region="admin.before"
      />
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
      <header ref={toolbarRef} id="admin-toolbar" tabIndex={-1} className="z-40 flex h-11 shrink-0 items-center bg-[#1d2327] text-[#f0f0f1] shadow-sm sm:h-8">
        <a
          href={siteHref(surfaceHref)}
          className="flex h-11 min-w-0 max-w-56 items-center gap-1.5 px-2 text-xs text-[#f0f0f1] hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:max-w-72 sm:px-3"
        >
          {siteIconURL ? (
            <img src={siteIconURL} alt="" className="size-4 shrink-0 object-cover" />
          ) : (
            <Building2 size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
          )}
          <span className="truncate max-sm:sr-only">{toolbarSurfaceName}</span>
        </a>
        <button
          ref={mobileMenuButtonRef}
          type="button"
          aria-label="Open navigation"
          aria-controls="mobile-admin-navigation"
          aria-expanded={mobileOpen}
          className="grid h-11 w-11 shrink-0 place-items-center hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 md:hidden"
          onClick={() => setMobileOpen(true)}
        >
          <Menu size={20} />
        </button>
        <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('networks')}>
          <button
            type="button"
            aria-label="My Networks"
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'networks'}
            className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
            onClick={() => toggleToolbarMenu('networks')}
          >
            <Network size={16} aria-hidden="true" />
            <span className="hidden sm:inline">My Networks</span>
          </button>
          {toolbarMenu === 'networks' && (
          <div role="menu" aria-label="My Networks" className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] py-1 text-[#f0f0f1] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-72">
            {accessibleNetworks.isLoading ? (
              <p className="px-3 py-2 text-xs text-[#c3c4c7]" role="status">Loading Networks…</p>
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
              <div className="py-1">
                {toolbarNetworks?.map((network) => {
                  const sites = network.sites;
                  const networkAdminSite = network.url ?? sites[0]?.url;
                  const rootSite = rootSiteForNetwork(sites, network.url);
                  const active = activeNetworkID === network.id;
                  return (
                    <div
                      key={network.id}
                      role="none"
                      className="group/network relative"
                      onMouseEnter={() => setActiveNetworkID(network.id)}
                      onFocusCapture={() => setActiveNetworkID(network.id)}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={active}
                        className="flex h-8 w-full items-center gap-2 px-3 text-left text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                        onClick={() => setActiveNetworkID(active ? null : network.id)}
                      >
                        {rootSite?.icon_url ? (
                          <img
                            src={siteIconTarget(rootSite.url, rootSite.icon_url)}
                            alt=""
                            className="size-4 shrink-0 object-cover"
                          />
                        ) : (
                          <Network size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{network.name}</span>
                        <ChevronRight size={13} className="shrink-0" aria-hidden="true" />
                      </button>
                      {active && (
                        <div role="menu" aria-label={`${network.name} Sites`} className="border-y border-[#3c434a] bg-[#32373c] py-1 shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-full sm:top-0 sm:w-40 sm:border">
                          {sites.length > 0 ? sites.map((site) => (
                            <a
                              key={site.id}
                              role="menuitem"
                              href={adminSiteTarget(site.url, environment.site_url, '/admin')}
                              className="flex h-8 items-center gap-2 px-3 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              {site.icon_url ? (
                                <img src={siteIconTarget(site.url, site.icon_url)} alt="" className="size-4 shrink-0 object-cover" />
                              ) : (
                                <Building2 size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
                              )}
                              <span className="truncate">{site.name}</span>
                            </a>
                          )) : (
                            <p className="px-3 py-2 text-xs text-[#a7aaad]">No active Sites.</p>
                          )}
                          {network.can_administer && networkAdminSite && (
                            <a
                              role="menuitem"
                              href={adminSiteTarget(networkAdminSite, environment.site_url, '/admin/network')}
                              className="mt-1 flex h-8 items-center gap-2 border-t border-white/10 px-3 pt-1 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <SettingsIcon size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
                              Network Admin
                            </a>
                          )}
                          {environment.platform_admin
                            && isPlatformNetwork(sites, environment.platform_url)
                            && environment.platform_url && (
                            <a
                              role="menuitem"
                              href={adminSiteTarget(
                                environment.platform_url,
                                environment.site_url,
                                '/admin/platform',
                              )}
                              className="flex h-8 items-center gap-2 px-3 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <ShieldCheck size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
                              Platform Admin
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}
        </div>
        <Link
          href="/admin/posts/new"
          className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white sm:h-8 sm:px-3"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="hidden sm:inline">New</span>
        </Link>
        <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('search')}>
          <button
            type="button"
            aria-label="Search administration"
            aria-haspopup="dialog"
            aria-expanded={toolbarMenu === 'search'}
            className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
            onClick={() => toggleToolbarMenu('search')}
          >
            <Search size={16} aria-hidden="true" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden font-sans text-[11px] text-[#a7aaad] lg:inline">Ctrl+K</kbd>
          </button>
          {toolbarMenu === 'search' && (
            <div role="dialog" aria-label="Search administration" className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] p-2 shadow-xl sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-72">
              <label className="sr-only" htmlFor="admin-toolbar-search">Search administration</label>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#646970]" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  id="admin-toolbar-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search administration"
                  className="h-8 w-full border border-[#8c8f94] bg-white pl-8 pr-2 text-xs text-[#1d2327] outline-none focus:border-[var(--teal-600)] focus:ring-1 focus:ring-[var(--teal-600)]"
                />
              </div>
              <div className="mt-1 max-h-64 overflow-y-auto py-1">
                {searchDestinations.length > 0 ? searchDestinations.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex h-8 items-center px-2 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                    onClick={closeToolbarMenu}
                  >
                    {item.label}
                  </Link>
                )) : (
                  <p className="px-2 py-2 text-xs text-[#a7aaad]">No matching admin page.</p>
                )}
              </div>
            </div>
          )}
        </div>

        {toolbarLanguages.length > 1 && (
          <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('languages')}>
            <button
              type="button"
              aria-label="Content language"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === 'languages'}
              className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
              onClick={() => toggleToolbarMenu('languages')}
            >
              <Globe2 size={16} aria-hidden="true" />
              <span className="hidden lg:inline">{activeLanguage?.name ?? 'Languages'}</span>
            </button>
            {toolbarMenu === 'languages' && (
              <div role="menu" aria-label="Content language" className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] py-1 text-[#f0f0f1] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-48">
                <p className="border-b border-white/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#a7aaad]">Manage content in</p>
                {toolbarLanguages.map((language) => (
                  <Link
                    key={language.package_key}
                    role="menuitem"
                    href={adminLanguageHref('/admin/posts', '', language.locale)}
                    aria-current={activeLanguage?.locale === language.locale ? 'true' : undefined}
                    className="flex h-8 items-center justify-between gap-3 px-3 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                    onClick={closeToolbarMenu}
                  >
                    <span>{language.name}</span>
                    <span className="text-[10px] uppercase text-[#a7aaad]">{language.locale}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="ml-auto h-11 sm:h-8">
          <NotificationCenter
            admin
            open={toolbarMenu === 'notifications'}
            onOpenChange={(nextOpen) => {
              if (nextOpen) openToolbarMenu('notifications');
              else if (toolbarMenu === 'notifications') closeToolbarMenu();
            }}
          />
        </div>

        <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('account')}>
          <button
            type="button"
            aria-label="Account"
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'account'}
            className="flex h-11 items-center gap-2 px-2.5 text-xs text-[#f0f0f1] hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8"
            onClick={() => toggleToolbarMenu('account')}
          >
            <span className="hidden max-w-44 truncate sm:inline">
              Howdy, <strong>{environment.user.display_name}</strong>
            </span>
            <UserAvatar name={environment.user.display_name} />
          </button>
          {toolbarMenu === 'account' && (
          <div role="menu" aria-label="Account" className="absolute right-0 top-11 z-50 w-72 border border-[#3c434a] bg-[#2c3338] p-3 text-[#f0f0f1] shadow-xl sm:top-8">
            <div className="flex gap-3">
              <UserAvatar name={environment.user.display_name} large />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{environment.user.display_name}</p>
                <p className="truncate text-xs text-[#c3c4c7]">{environment.user.email}</p>
              </div>
            </div>
            <div className="mt-3 border-t border-white/10 pt-2">
              <button
                type="button"
                role="menuitem"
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
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <ThemeRegion
          context={{
            area,
            path: pathname,
            siteHref,
            site: { networkName: environment.network_name, siteName: environment.site_name },
            surface: 'admin',
          }}
          registry={siteExtensionRegistry}
          region="admin.navigation.before"
        />
        <aside
          className={`hidden shrink-0 transition-[width] duration-150 md:block ${
            collapsed ? 'w-9' : 'w-9 lg:w-40'
          }`}
        >
          {sidebar()}
        </aside>
        <ThemeRegion
          context={{
            area,
            path: pathname,
            siteHref,
            site: { networkName: environment.network_name, siteName: environment.site_name },
            surface: 'admin',
          }}
          registry={siteExtensionRegistry}
          region="admin.navigation.after"
        />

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
          <ThemeRegion
            context={{
              area,
              path: pathname,
              siteHref,
              site: { networkName: environment.network_name, siteName: environment.site_name },
              surface: 'admin',
            }}
            registry={siteExtensionRegistry}
            region="admin.content.before"
          />
          {children}
          <ThemeRegion
            context={{
              area,
              path: pathname,
              siteHref,
              site: { networkName: environment.network_name, siteName: environment.site_name },
              surface: 'admin',
            }}
            registry={siteExtensionRegistry}
            region="admin.content.after"
          />
          <footer
            role="contentinfo"
            className="mt-auto px-5 py-3 text-xs text-[var(--text-secondary)]"
          >
            <p>Thank you for creating with {environment.site_name}.</p>
            <ThemeRegion
              context={{
                area,
                path: pathname,
                siteHref,
                site: { networkName: environment.network_name, siteName: environment.site_name },
                surface: 'admin',
              }}
              registry={siteExtensionRegistry}
              region="admin.footer"
            />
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
        large ? 'size-12 text-sm' : 'size-5 text-[9px]'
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
