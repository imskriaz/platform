'use client';

import { ApiError, type AdminEnvironment } from '@platform/api-client';
import {
  useAllAdminPlugins,
  useAdminComments,
  useAdminPostTypes,
  useAccessibleNetworks,
  useActiveLanguages,
  useLanguageCatalog,
  useLogout,
  useSiteSettings,
  useApiInfo,
} from '@platform/api-client';
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  Files,
  Images,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquareText,
  Network,
  Languages,
  Plug,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Settings as SettingsIcon,
  Users,
  X,
} from 'lucide-react';
import { FieldTranslationProvider, ThemeRegion, effectiveSiteExtensionRegistry, type AdminThemeMenuItem, type AdminThemeRegistry } from '@platform/ui';
import { useLocation, useSearchParams } from 'react-router';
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
import { AppearanceModeControl, useAppearanceMode } from '@/components/AppearanceMode';
import { siteExtensionRegistry } from '@/extensions/registry';
import {
  AdminThemeProvider,
  adminThemePersistenceScope,
  adminThemeStyle,
  installedAdminThemeRegistry,
  resolveAdminTheme,
  useAdminThemeSelection,
} from '@/extensions/admin-theme';
import { useAdminLanguageSelection } from './adminLanguageContext';
import { usePluginApplications } from '@/extensions/application-api';
import { AdminLocalizationProvider, adminTranslator } from './adminLocalization';
import { useOwnerCatalogs } from '@/extensions/owner-localization';
import { siteDesignSystemStyle } from '@/lib/siteDesignSystem';
import {
  ADMIN_NAVIGATION_MAX_WIDTH,
  ADMIN_NAVIGATION_MIN_WIDTH,
  clampAdminNavigationWidth,
  readRememberedAdminNavigationWidth,
  rememberAdminNavigationWidth,
} from './adminNavigationWidth';

const navigationIcons = {
  dashboard: LayoutDashboard,
  posts: FileText,
  pages: Files,
  comments: MessageSquareText,
  forms: ListChecks,
  media: Images,
  customiser: Palette,
  users: Users,
  'member-types': Users,
  memberships: ShieldCheck,
  settings: SettingsIcon,
  networks: Network,
  sites: Building2,
  plugins: Plug,
  themes: Palette,
  languages: Languages,
  roles: ShieldCheck,
  tasks: Activity,
  database: Database,
};

const TWEMOJI_FLAG_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg';

type ToolbarMenu = 'networks' | 'new' | 'search' | 'languages' | 'notifications' | 'account';

export function AdminShell({
  children,
  destination,
  area,
  environment,
  postType,
  profileEnabled,
  membershipsEnabled,
  adminThemeRegistry = installedAdminThemeRegistry,
  adminThemeKey,
}: {
  children: React.ReactNode;
  destination: AdminDestination;
  area: AdminArea;
  environment: AdminEnvironment;
  postType?: string;
  profileEnabled: boolean;
  membershipsEnabled: boolean;
  adminThemeRegistry?: AdminThemeRegistry;
  adminThemeKey?: string | null;
}) {
  const appearance = useAppearanceMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navigationWidth, setNavigationWidth] = useState<number | null>(null);
  const [navigationResizing, setNavigationResizing] = useState(false);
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
  const toolbarAutoOpenRef = useRef<ToolbarMenu | null>(null);
  const navigationResizeRef = useRef<{ pointerID: number; startX: number; startWidth: number } | null>(null);
  const navigationWidthRef = useRef<number | null>(null);
  const siteHref = useSiteHref();
  const pathname = useLocation().pathname;
  const [searchParameters] = useSearchParams();
  const installedApplications = usePluginApplications(area === 'site');
  const accessibleNetworks = useAccessibleNetworks({ enabled: networksMenuOpened });
  const activeLanguages = useActiveLanguages({ retry: false });
  const siteSettings = useSiteSettings({ retry: false });
  const siteInfo = useApiInfo();
  const postTypes = useAdminPostTypes({ retry: false });
  const pendingComments = useAdminComments(
    { status: 'pending', limit: 1, offset: 0 },
    { enabled: area === 'site', retry: false },
  );
  const enabledPlugins = useAllAdminPlugins(
    { scope_type: area, state: 'enabled' },
    { retry: false },
  );
  const extensionRegistry = useMemo(
    () => effectiveSiteExtensionRegistry(siteExtensionRegistry, enabledPlugins.data?.items.map(({ plugin_key }) => plugin_key) ?? []),
    [enabledPlugins.data?.items],
  );
  const logout = useLogout({
    onSuccess: () => window.location.assign(siteHref('/')),
  });
  const commentsForbidden = (
    pendingComments.error instanceof ApiError
    && [401, 403].includes(pendingComments.error.status)
  );
  const commentsVisible = pendingComments.isFetched && !commentsForbidden;
  const rawNavigation = useMemo(() => area === 'platform'
    ? createPlatformAdminNavigation(profileEnabled, enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [])
    : area === 'network'
      ? environment.multisite
        ? createNetworkAdminNavigation(profileEnabled, membershipsEnabled, enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [])
        : []
      : createSiteAdminNavigation(
          postTypes.data?.items ?? [],
          enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [],
          installedApplications.data?.items ?? [],
        ).filter((item) => commentsVisible || item.destination !== 'comments'), [
          area,
          commentsVisible,
          enabledPlugins.data?.items,
          membershipsEnabled,
          installedApplications.data?.items,
          postTypes.data?.items,
          profileEnabled,
          environment.multisite,
        ]);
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
  const toolbarNetworks = accessibleNetworks.data?.items;
  const toolbarLanguages = activeLanguages.data ?? [];
  const toolbarPostTypes = useMemo(() => (postTypes.data?.items ?? []).filter((definition) => (
    definition.show_ui !== false && definition.show_in_admin_bar !== false
  )), [postTypes.data?.items]);
  const primaryAdminLocale = siteSettings.data?.primary_locale ?? siteInfo.data?.primary_locale ?? null;
  const { language: activeLanguage, selectLanguage } = useAdminLanguageSelection({
    languages: toolbarLanguages,
    primaryLocale: primaryAdminLocale,
    siteID: environment.site_id,
  });
  const adminLocale = activeLanguage?.locale ?? primaryAdminLocale ?? 'en';
  const languageCatalog = useLanguageCatalog(adminLocale, { enabled: adminLocale !== 'en' });
  const catalog = languageCatalog.data;
  const __ = useMemo(() => adminTranslator(adminLocale, catalog), [adminLocale, catalog]);
  const ownerDomains = useMemo(() => [...(installedApplications.data?.items.map((item) => item.text_domain) ?? []), ...(postTypes.data?.items.flatMap((type) => type.text_domain ? [type.text_domain] : []) ?? [])], [installedApplications.data?.items, postTypes.data?.items]);
  const ownerTranslators = useOwnerCatalogs(adminLocale, ownerDomains);
  const navigation = rawNavigation.map((item) => ({ ...item,
    label: item.textDomain ? ownerTranslators.get(item.textDomain)?.(item.label) ?? item.label : __(item.label),
    submenu: item.submenu?.map((child) => ({ ...child, label: item.textDomain ? ownerTranslators.get(item.textDomain)?.(child.label) ?? child.label : __(child.label) })),
  }));
  const navigationGroups = groupAdminNavigation(navigation);
  const destinationLabel = navigationDestinationLabel(navigation, destination, postType) ?? __('Administration');
  const adminThemeScope = adminThemePersistenceScope({
    area,
    networkID: environment.network_id,
    siteID: environment.site_id,
  });
  useEffect(() => {
    let remembered: number | null = null;
    try {
      remembered = readRememberedAdminNavigationWidth(window.localStorage, adminThemeScope);
    } catch {
      // The theme width remains usable when browser storage is unavailable.
    }
    navigationWidthRef.current = remembered;
    setNavigationWidth(remembered);
  }, [adminThemeScope]);
  const { themeKey: selectedAdminThemeKey, selectTheme: selectAdminTheme } = useAdminThemeSelection({
    registry: adminThemeRegistry,
    persistenceScope: adminThemeScope,
    requestedKey: adminThemeKey,
  });
  const adminTheme = resolveAdminTheme(adminThemeRegistry, selectedAdminThemeKey).theme;
  const adminThemeContext = {
    area,
    path: pathname,
    siteName: environment.site_name,
    networkName: environment.network_name,
    userDisplayName: environment.user.display_name,
  } as const;
  const adminThemeMenus = useMemo<readonly AdminThemeMenuItem[]>(() => navigation.map((item) => ({
    key: `core.${String(item.destination)}${item.postType ? `.${item.postType}` : ''}`,
    label: item.label,
    href: item.href,
    active: navigationItemIsActive(item, destination, postType),
    children: item.submenu?.map((child, index) => ({
      key: `core.${String(item.destination)}.${index}`,
      label: child.label,
      href: child.href,
      active: Boolean(child.destination && child.destination === destination),
    })),
  })), [destination, navigation, postType]);

  useEffect(() => {
    document.documentElement.lang = adminLocale;
  }, [adminLocale]);
  const siteIconURL = siteIconTarget(environment.site_url, environment.site_icon_url);
  const pendingCommentCount = pendingComments.data?.page.total ?? 0;
  const searchDestinations = useMemo(() => {
    const unique = new Map<string, { href: string; label: string }>();
    for (const item of navigation) {
      unique.set(item.href, { href: item.href, label: item.label });
      for (const child of item.submenu ?? []) {
        unique.set(child.href, { href: child.href, label: child.label });
      }
    }
    const query = searchQuery.trim().toLowerCase();
    return [...unique.values()].filter((item) => (
      item.label.toLowerCase().includes(query)
    ));
  }, [navigation, searchQuery]);

  const cancelToolbarClose = () => {
    if (toolbarCloseTimerRef.current) {
      clearTimeout(toolbarCloseTimerRef.current);
      toolbarCloseTimerRef.current = null;
    }
  };

  const openToolbarMenu = (menu: ToolbarMenu) => {
    cancelToolbarClose();
    toolbarAutoOpenRef.current = menu;
    setToolbarMenu(menu);
    if (menu === 'networks') {
      setNetworksMenuOpened(true);
    }
  };

  const toggleToolbarMenu = (menu: ToolbarMenu) => {
    cancelToolbarClose();
    const openedAutomatically = toolbarAutoOpenRef.current === menu;
    toolbarAutoOpenRef.current = null;
    setToolbarMenu((current) => current === menu && !openedAutomatically ? null : menu);
    if (menu === 'networks') setNetworksMenuOpened(true);
    setActiveNetworkID(null);
  };

  const closeToolbarMenu = () => {
    cancelToolbarClose();
    toolbarAutoOpenRef.current = null;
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
      event.currentTarget.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
      closeToolbarMenu();
    },
  });

  useEffect(() => {
    document.title = `${__(destinationLabel)} ‹ ${surfaceName}`;
  }, [destinationLabel, surfaceName, __]);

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
        toolbarAutoOpenRef.current = null;
        setToolbarMenu(null);
        setActiveNetworkID(null);
      }
    };
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toolbarAutoOpenRef.current = null;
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

  const updateNavigationWidth = (value: number) => {
    const next = clampAdminNavigationWidth(value);
    navigationWidthRef.current = next;
    setNavigationWidth(next);
  };

  const persistNavigationWidth = () => {
    const width = navigationWidthRef.current;
    if (width !== null) {
      try {
        rememberAdminNavigationWidth(window.localStorage, adminThemeScope, width);
      } catch {
        // The current width remains usable when browser storage is unavailable.
      }
    }
  };

  const navigationResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (collapsed || navigationResizeRef.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const aside = event.currentTarget.parentElement;
    const startWidth = aside?.getBoundingClientRect().width;
    if (!startWidth) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    navigationResizeRef.current = { pointerID: event.pointerId, startX: event.clientX, startWidth };
    updateNavigationWidth(startWidth);
    setNavigationResizing(true);
  };

  const navigationResizeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = navigationResizeRef.current;
    if (!drag || drag.pointerID !== event.pointerId) return;
    updateNavigationWidth(drag.startWidth + event.clientX - drag.startX);
  };

  const navigationResizeEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = navigationResizeRef.current;
    if (!drag || drag.pointerID !== event.pointerId) return;
    navigationResizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    persistNavigationWidth();
    setNavigationResizing(false);
  };

  const navigationResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (collapsed) return;
    const aside = event.currentTarget.parentElement;
    const currentWidth = navigationWidthRef.current ?? aside?.getBoundingClientRect().width;
    if (!currentWidth) return;
    const nextWidth = event.key === 'ArrowLeft'
      ? currentWidth - 8
      : event.key === 'ArrowRight'
        ? currentWidth + 8
        : event.key === 'Home'
          ? ADMIN_NAVIGATION_MIN_WIDTH
          : event.key === 'End'
            ? ADMIN_NAVIGATION_MAX_WIDTH
            : null;
    if (nextWidth === null) return;
    event.preventDefault();
    updateNavigationWidth(nextWidth);
    try {
      rememberAdminNavigationWidth(window.localStorage, adminThemeScope, clampAdminNavigationWidth(nextWidth));
    } catch {
      // The current width remains usable when browser storage is unavailable.
    }
  };

  const sidebar = (mobile = false) => (
    <div className="flex h-full flex-col bg-[var(--admin-theme-surface-navigation)] text-[var(--admin-theme-text-inverse)]">
      <nav className="flex-1 overflow-y-auto py-3" aria-label={__(`${area === 'platform' ? 'Platform' : area === 'network' ? 'Network' : 'Site'} administration`)}>
        {navigationGroups.map((group, groupIndex) => {
          const groupActive = group.items.some((item) => navigationItemIsActive(item, destination, postType));
          const groupOpen = !group.label || collapsed || expandedSections[group.label] !== false || groupActive;
          return (
            <div key={group.label ?? `ungrouped-${groupIndex}`} className={groupIndex === 0 ? '' : 'mt-1 border-t border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] pt-1'}>
              {group.label && !collapsed && (
                <button
                  type="button"
                  className={`flex min-h-8 w-full items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] ${mobile ? '' : 'hidden lg:flex'}`}
                  aria-expanded={groupOpen}
                  onClick={() => setExpandedSections((current) => ({ ...current, [group.label!]: !groupOpen }))}
                >
                  <span>{__(group.label)}</span>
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
                      aria-current={active ? 'page' : undefined}
                      aria-label={navigationItem.destination === 'comments' && pendingCommentCount > 0
                        ? `${__('Comments')} (${pendingCommentCount})`
                        : undefined}
                      title={!mobile && collapsed ? label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`admin-navigation-item relative flex items-center gap-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] ${
                        mobile ? 'min-h-11' : 'min-h-9'
                      } ${
                        !mobile && collapsed
                          ? 'justify-center px-0'
                          : mobile
                            ? 'px-3'
                            : 'justify-center px-0 lg:justify-start lg:px-3'
                      } ${
                        active
                          ? 'bg-[var(--admin-theme-accent-strong)] text-[var(--admin-theme-text-inverse)]'
                          : 'text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)]'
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
                      {navigationItem.destination === 'comments' && pendingCommentCount > 0 && (!collapsed || mobile) && (
                        <span
                          className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--danger-strong)] px-1.5 text-[10px] font-semibold leading-5 text-[var(--admin-theme-text-inverse)]"
                          aria-hidden="true"
                        >
                          {pendingCommentCount > 99 ? '99+' : pendingCommentCount}
                        </span>
                      )}
                    </Link>
                    {active && submenu && (!collapsed || mobile) && (
                      <div className={mobile ? '' : 'hidden lg:block'}>
                        {submenu.map((child) => {
                          const childPath = siteHref(child.href.split('?')[0] ?? child.href);
                          const childType = new URLSearchParams(child.href.split('?')[1] ?? '').get('type');
                          const childCurrent = (pathname === childPath || pathname === `${childPath}/`)
                            && (!childType || searchParameters.get('type') === childType);
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              aria-current={childCurrent ? 'page' : undefined}
                              onClick={() => setMobileOpen(false)}
                              className={`admin-submenu-item flex min-h-7 items-center bg-[var(--admin-theme-surface-navigation)] py-1 pl-10 pr-3 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] ${childCurrent ? 'font-semibold' : 'font-normal'}`}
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
          className={`hidden min-h-9 w-full shrink-0 items-center gap-2.5 border-t border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] lg:flex ${
            collapsed ? 'justify-center px-0' : 'px-3'
          }`}
          onClick={() => setCollapsed((current) => !current)}
          aria-label={__(collapsed ? 'Expand navigation' : 'Collapse navigation')}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          {!collapsed && <span>{__('Collapse menu')}</span>}
        </button>
      )}
    </div>
  );

  return (
    <AdminLocalizationProvider locale={adminLocale} catalog={catalog}>
    <FieldTranslationProvider translate={__}>
    <AdminThemeProvider registry={adminThemeRegistry} designSystem={siteInfo.data?.design_system} themeKey={selectedAdminThemeKey} onSelectTheme={selectAdminTheme}>
    <adminTheme.shell.Root context={adminThemeContext}>
    <div lang={adminLocale}
      className="admin-shell flex h-full min-h-0 flex-col bg-[var(--surface-2)]"
      data-admin-theme={adminTheme.key}
      style={{ ...siteDesignSystemStyle(siteInfo.data?.design_system), ...adminThemeStyle(adminTheme.tokens) }}
    >
      <ThemeRegion
        context={{
          area,
          path: pathname,
          siteHref,
          site: { networkName: environment.network_name, siteName: environment.site_name },
          surface: 'admin',
        }}
        registry={extensionRegistry}
        region="admin.before"
      />
      <a
        href="#admin-main"
        className="sr-only z-[60] bg-[var(--admin-theme-surface-panel)] px-3 py-2 text-sm text-[var(--admin-theme-accent-primary)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        {__('Skip to main content')}
      </a>
      <a
        href="#admin-toolbar"
        className="sr-only z-[60] bg-[var(--admin-theme-surface-panel)] px-3 py-2 text-sm text-[var(--admin-theme-accent-primary)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        {__('Skip to toolbar')}
      </a>
      <adminTheme.shell.Topbar context={adminThemeContext}>
      <header ref={toolbarRef} id="admin-toolbar" tabIndex={-1} className="z-40 flex h-11 shrink-0 items-center border-b border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] bg-[var(--admin-theme-surface-topbar)] text-[var(--admin-theme-text-inverse)]">
        <a
          href={siteHref(surfaceHref)}
          className="flex h-11 min-w-11 max-w-56 items-center gap-1.5 px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:max-w-72 sm:px-3"
        >
          {siteIconURL ? (
            <img src={siteIconURL} alt="" className="size-4 shrink-0 object-cover" />
          ) : (
            <Building2 size={16} className="shrink-0 text-[var(--admin-theme-text-inverse)]" aria-hidden="true" />
          )}
          <span className="truncate max-sm:sr-only">{toolbarSurfaceName}</span>
        </a>
        <button
          ref={mobileMenuButtonRef}
          type="button"
          aria-label={__('Open navigation')}
          aria-controls="mobile-admin-navigation"
          aria-expanded={mobileOpen}
          className="grid h-11 w-11 shrink-0 place-items-center hover:bg-[var(--admin-theme-navigation-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] md:hidden"
          onClick={() => setMobileOpen(true)}
        >
          <Menu size={20} />
        </button>
        <div className="relative hidden h-11 sm:block" {...toolbarMenuEvents('networks')}>
          <button
            type="button"
            aria-label={__('My Networks')}
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'networks'}
            className="flex h-11 min-w-11 items-center gap-1.5 px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:px-3"
            onClick={() => toggleToolbarMenu('networks')}
          >
            <Network size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{__('My Networks')}</span>
          </button>
          {toolbarMenu === 'networks' && (
          <div role="menu" aria-label={__('My Networks')} className="fixed left-2 right-2 top-11 z-50 border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] py-1 text-[var(--admin-theme-text-inverse)] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-full sm:w-72">
            {accessibleNetworks.isLoading ? (
              <p className="px-3 py-2 text-xs text-[var(--admin-theme-text-inverse)]" role="status">{__('Loading Networks…')}</p>
            ) : accessibleNetworks.error ? (
              <div className="px-3 py-2">
                <p className="text-xs text-[var(--danger)]">{__('Networks unavailable.')}</p>
                <button
                  type="button"
                  className="mt-1 min-h-11 min-w-11 text-xs text-[var(--admin-theme-accent-primary)] hover:underline"
                  onClick={() => accessibleNetworks.refetch()}
                >
                  {__('Try again')}
                </button>
              </div>
            ) : accessibleNetworks.data?.items.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[var(--admin-theme-text-inverse)]">{__('No active Networks.')}</p>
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
                        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                        onClick={() => setActiveNetworkID(active ? null : network.id)}
                      >
                        {rootSite?.icon_url ? (
                          <img
                            src={siteIconTarget(rootSite.url, rootSite.icon_url)}
                            alt=""
                            className="size-4 shrink-0 object-cover"
                          />
                        ) : (
                          <Network size={16} className="shrink-0 text-[var(--admin-theme-text-inverse)]" aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{network.name}</span>
                        <ChevronRight size={13} className="shrink-0" aria-hidden="true" />
                      </button>
                      {active && (
                        <div role="menu" aria-label={`${network.name} Sites`} className="border-y border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] py-1 shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-full sm:top-0 sm:w-40 sm:border">
                          {sites.length > 0 ? sites.map((site) => (
                            <a
                              key={site.id}
                              role="menuitem"
                              href={adminSiteTarget(site.url, environment.site_url, '/admin')}
                              className="flex min-h-11 items-center gap-2 px-3 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              {site.icon_url ? (
                                <img src={siteIconTarget(site.url, site.icon_url)} alt="" className="size-4 shrink-0 object-cover" />
                              ) : (
                                <Building2 size={16} className="shrink-0 text-[var(--admin-theme-text-inverse)]" aria-hidden="true" />
                              )}
                              <span className="truncate">{site.name}</span>
                            </a>
                          )) : (
                            <p className="px-3 py-2 text-xs text-[var(--admin-theme-text-inverse)]">{__('No active Sites.')}</p>
                          )}
                          {network.can_administer && networkAdminSite && (
                            <a
                              role="menuitem"
                              href={adminSiteTarget(networkAdminSite, environment.site_url, '/admin/network')}
                              className="mt-1 flex min-h-11 items-center gap-2 border-t border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] px-3 pt-1 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <SettingsIcon size={16} className="shrink-0 text-[var(--admin-theme-text-inverse)]" aria-hidden="true" />
                              {__('Network Admin')}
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
                              className="flex min-h-11 items-center gap-2 px-3 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <ShieldCheck size={16} className="shrink-0 text-[var(--admin-theme-text-inverse)]" aria-hidden="true" />
                              {__('Platform Admin')}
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
        <div className="relative h-11" {...toolbarMenuEvents('new')}>
          <button
            type="button"
            aria-label={__('New content')}
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'new'}
            className="flex h-11 min-w-11 items-center gap-1.5 px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:px-3"
            onClick={() => toggleToolbarMenu('new')}
          >
            <Plus size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{__('New')}</span>
          </button>
          {toolbarMenu === 'new' && (
            <div role="menu" aria-label={__('New content')} className="fixed left-2 right-2 top-11 z-50 border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] py-1 text-[var(--admin-theme-text-inverse)] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-full sm:w-48">
              {postTypes.isLoading ? (
                <p className="px-3 py-2 text-xs text-[var(--admin-theme-text-inverse)]" role="status">{__('Loading content types…')}</p>
              ) : postTypes.error ? (
                <div className="px-3 py-2">
                  <p className="text-xs text-[var(--danger)]">{__('Content types unavailable.')}</p>
                  <button
                    type="button"
                    className="mt-1 min-h-11 min-w-11 text-xs text-[var(--admin-theme-accent-primary)] hover:underline"
                    onClick={() => postTypes.refetch()}
                  >
                    {__('Try again')}
                  </button>
                </div>
              ) : toolbarPostTypes.length === 0 ? (
                <p className="px-3 py-2 text-xs text-[var(--admin-theme-text-inverse)]">{__('No content types available.')}</p>
              ) : toolbarPostTypes.map((definition) => (
                <Link
                  key={definition.key}
                  href={newContentHref(definition.key)}
                  role="menuitem"
                  className="flex min-h-11 items-center px-3 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                  onClick={closeToolbarMenu}
                >
                  {definition.text_domain ? ownerTranslators.get(definition.text_domain)?.(definition.labels.singular_name) ?? definition.labels.singular_name : definition.owner === 'site' ? definition.labels.singular_name : __(definition.labels.singular_name)}
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="relative hidden h-11 sm:block" {...toolbarMenuEvents('search')}>
          <button
            type="button"
            aria-label={__('Search administration')}
            aria-haspopup="dialog"
            aria-expanded={toolbarMenu === 'search'}
            className="flex h-11 min-w-11 items-center gap-1.5 px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:px-3"
            onClick={() => toggleToolbarMenu('search')}
          >
            <Search size={16} aria-hidden="true" />
            <span className="hidden md:inline">{__('Search')}</span>
            <kbd className="hidden font-sans text-[11px] text-[var(--admin-theme-text-inverse)] lg:inline">Ctrl+K</kbd>
          </button>
          {toolbarMenu === 'search' && (
            <div role="dialog" aria-label={__('Search administration')} className="fixed left-2 right-2 top-11 z-50 border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] p-2 shadow-xl sm:absolute sm:left-0 sm:right-auto sm:top-full sm:w-72">
              <label className="sr-only" htmlFor="admin-toolbar-search">{__('Search administration')}</label>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--admin-theme-text-muted)]" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  id="admin-toolbar-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={__('Search administration')}
                  className="h-11 w-full border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-panel)] pl-8 pr-2 text-xs text-[var(--admin-theme-text-primary)] outline-none focus:border-[var(--admin-theme-accent-primary)] focus:ring-1 focus:ring-[var(--admin-theme-focus-ring)]"
                />
              </div>
              <div className="mt-1 max-h-64 overflow-y-auto py-1">
                {searchDestinations.length > 0 ? searchDestinations.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex min-h-11 items-center px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                    onClick={closeToolbarMenu}
                  >
                    {item.label}
                  </Link>
                )) : (
                  <p className="px-2 py-2 text-xs text-[var(--admin-theme-text-inverse)]">{__('No matching admin page.')}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {area === 'site' && commentsVisible && (
          <Link
            href="/admin/comments"
            aria-label={pendingCommentCount > 0
              ? `${__('Comments')} (${pendingCommentCount})`
              : __('Comments')}
            className="relative hidden h-11 min-w-11 place-items-center px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:grid"
          >
            <MessageSquareText size={16} aria-hidden="true" />
            {pendingCommentCount > 0 && (
              <span aria-hidden="true" className="absolute right-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--danger-strong)] px-1 text-[9px] font-semibold leading-4 text-[var(--admin-theme-text-inverse)] sm:-right-1 sm:-top-1">
                {pendingCommentCount > 99 ? '99+' : pendingCommentCount}
              </span>
            )}
          </Link>
        )}

        {toolbarLanguages.length > 1 && (
          <div className="relative h-11" {...toolbarMenuEvents('languages')}>
            <button
              type="button"
              aria-label={__('Content language')}
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === 'languages'}
              className="flex h-11 min-w-11 items-center gap-1.5 px-2 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)] sm:px-3"
              onClick={() => toggleToolbarMenu('languages')}
            >
              <LanguageFlag emoji={activeLanguage?.flag_emoji} />
              <span className="hidden lg:inline">{__(activeLanguage?.name ?? 'Languages')}</span>
              <span className="hidden text-[10px] uppercase tracking-wide text-[var(--admin-theme-text-inverse)] sm:inline">{activeLanguage?.locale}</span>
            </button>
            {toolbarMenu === 'languages' && (
              <div role="menu" aria-label={__('Content language')} className="fixed left-2 right-2 top-11 z-50 border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] py-1 text-[var(--admin-theme-text-inverse)] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-full sm:w-48">
                <p className="border-b border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--admin-theme-text-inverse)]">{__('Manage content in')}</p>
                {toolbarLanguages.map((language) => (
                  <button
                    key={language.language_key}
                    type="button"
                    role="menuitem"
                    aria-current={activeLanguage?.locale === language.locale ? 'true' : undefined}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] focus:bg-[var(--admin-theme-navigation-hover)] focus:text-[var(--admin-theme-text-inverse)] focus:outline-none"
                    onClick={(event) => {
                      event.preventDefault();
                      selectLanguage(language.locale);
                      closeToolbarMenu();
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <LanguageFlag emoji={language.flag_emoji} />
                      <span className="truncate">{__(language.name)}</span>
                    </span>
                    <span className="text-[10px] uppercase text-[var(--admin-theme-text-inverse)]">{language.locale}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="ml-auto h-11">
          <NotificationCenter
            admin
            locale={adminLocale}
            translate={__}
            open={toolbarMenu === 'notifications'}
            onOpenChange={(nextOpen) => {
              if (nextOpen) openToolbarMenu('notifications');
              else if (toolbarMenu === 'notifications') closeToolbarMenu();
            }}
          />
        </div>

        <div className="h-11">
          <AppearanceModeControl mode={appearance.mode} onChange={appearance.setMode} translate={__} />
        </div>

        <div className="relative h-11" {...toolbarMenuEvents('account')}>
          <button
            type="button"
            aria-label={__('Account')}
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'account'}
            className="flex h-11 min-w-11 items-center gap-2 px-2.5 text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring)]"
            onClick={() => toggleToolbarMenu('account')}
          >
            <span className="hidden max-w-44 truncate sm:inline">
              {__('Howdy,')} <strong>{environment.user.display_name}</strong>
            </span>
            <UserAvatar name={environment.user.display_name} />
          </button>
          {toolbarMenu === 'account' && (
          <div role="menu" aria-label={__('Account')} className="absolute right-0 top-full z-50 w-72 border border-[var(--admin-theme-border-default)] bg-[var(--admin-theme-surface-navigation)] p-3 text-[var(--admin-theme-text-inverse)] shadow-xl">
            <div className="flex gap-3">
              <UserAvatar name={environment.user.display_name} large />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{environment.user.display_name}</p>
                <p className="truncate text-xs text-[var(--admin-theme-text-inverse)]">{environment.user.email}</p>
              </div>
            </div>
            <div className="mt-3 border-t border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] pt-2">
              <button
                type="button"
                role="menuitem"
                disabled={logout.isPending}
                className="flex min-h-11 w-full items-center gap-2 px-2 py-2 text-left text-xs text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] hover:text-[var(--admin-theme-text-inverse)] disabled:opacity-60"
                onClick={() => logout.mutate()}
              >
                <LogOut size={15} />
                {__(logout.isPending ? 'Signing out…' : 'Sign out')}
              </button>
              {logout.error && (
                <p className="px-2 pb-1 text-xs text-[var(--danger)]" role="alert">
                  {__('Sign out failed. Try again.')}
                </p>
              )}
            </div>
          </div>
          )}
        </div>
      </header>
      </adminTheme.shell.Topbar>

      <div className="flex min-h-0 flex-1">
        <adminTheme.shell.Navigation context={adminThemeContext} menus={adminThemeMenus}>
        <ThemeRegion
          context={{
            area,
            path: pathname,
            siteHref,
            site: { networkName: environment.network_name, siteName: environment.site_name },
            surface: 'admin',
          }}
          registry={extensionRegistry}
          region="admin.navigation.before"
        />
        <aside
          className={`relative hidden shrink-0 border-r border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_14%,transparent)] md:block ${navigationResizing ? '' : 'transition-[width] duration-150'} ${
            collapsed ? 'w-[var(--admin-theme-layout-navigation-collapsed)]' : 'w-[var(--admin-theme-layout-navigation-collapsed)] lg:w-[var(--admin-theme-layout-navigation)]'
          }`}
          style={!collapsed && navigationWidth !== null ? { width: `${navigationWidth}px` } : undefined}
        >
          {sidebar()}
          {!collapsed && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={__('Navigation width')}
              aria-valuemin={ADMIN_NAVIGATION_MIN_WIDTH}
              aria-valuemax={ADMIN_NAVIGATION_MAX_WIDTH}
              aria-valuenow={navigationWidth ?? undefined}
              className="group absolute inset-y-0 -right-1 z-20 hidden w-2 cursor-col-resize touch-none items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-[var(--admin-theme-focus-ring)] lg:flex"
              onPointerDown={navigationResizeStart}
              onPointerMove={navigationResizeMove}
              onPointerUp={navigationResizeEnd}
              onPointerCancel={navigationResizeEnd}
              onKeyDown={navigationResizeKeyDown}
            >
              <span className="h-10 w-px bg-transparent transition-colors group-hover:bg-[var(--admin-theme-focus-ring)]" aria-hidden="true" />
            </div>
          )}
        </aside>
        <ThemeRegion
          context={{
            area,
            path: pathname,
            siteHref,
            site: { networkName: environment.network_name, siteName: environment.site_name },
            surface: 'admin',
          }}
          registry={extensionRegistry}
          region="admin.navigation.after"
        />

        {mobileOpen && (
          <div className="fixed inset-x-0 bottom-0 top-11 z-50 md:hidden">
            <button
              aria-label={__('Close navigation')}
              className="absolute inset-0 bg-[color-mix(in_srgb,var(--admin-theme-surface-navigation)_60%,transparent)]"
              type="button"
              onClick={() => setMobileOpen(false)}
            />
            <aside
              ref={mobileNavigationRef}
              id="mobile-admin-navigation"
              aria-label={__('Mobile administration')}
              aria-modal="true"
              role="dialog"
              className="relative h-full w-[var(--admin-theme-layout-navigation)] shadow-2xl"
            >
              <button
                type="button"
                aria-label={__('Close navigation')}
              className="absolute right-1 top-1 z-10 grid h-11 w-11 place-items-center rounded-[var(--site-control-radius)] text-[var(--admin-theme-text-muted)] hover:bg-[var(--admin-theme-surface-panel)] hover:text-[var(--admin-theme-text-inverse)]"
                onClick={() => setMobileOpen(false)}
              >
                <X size={19} />
              </button>
              {sidebar(true)}
            </aside>
          </div>
        )}
        </adminTheme.shell.Navigation>

        <adminTheme.shell.Content context={adminThemeContext}>
        <div className="admin-content-scroll flex min-w-0 flex-1 flex-col overflow-y-auto">
          <ThemeRegion
            context={{
              area,
              path: pathname,
              siteHref,
              site: { networkName: environment.network_name, siteName: environment.site_name },
              surface: 'admin',
            }}
            registry={extensionRegistry}
            region="admin.content.before"
          />
          {enabledPlugins.error && (
            <div className="mx-4 mt-4 border border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-sm text-[var(--warning)]" role="alert">
              {__('Plugin navigation is temporarily unavailable. Core administration remains available.')}
            </div>
          )}
          {children}
          <ThemeRegion
            context={{
              area,
              path: pathname,
              siteHref,
              site: { networkName: environment.network_name, siteName: environment.site_name },
              surface: 'admin',
            }}
            registry={extensionRegistry}
            region="admin.content.after"
          />
          <adminTheme.shell.Footer context={adminThemeContext}>
          <footer
            role="contentinfo"
            className="mt-auto px-5 py-3 text-xs text-[var(--text-secondary)]"
          >
            <p>{__('Thank you for creating with {site}.', { site: environment.site_name })}</p>
            <ThemeRegion
              context={{
                area,
                path: pathname,
                siteHref,
                site: { networkName: environment.network_name, siteName: environment.site_name },
                surface: 'admin',
              }}
              registry={extensionRegistry}
              region="admin.footer"
            />
          </footer>
          </adminTheme.shell.Footer>
        </div>
        </adminTheme.shell.Content>
      </div>
    </div>
    </adminTheme.shell.Root>
    </AdminThemeProvider>
    </FieldTranslationProvider>
    </AdminLocalizationProvider>
  );
}

function LanguageFlag({ emoji }: { emoji?: string }) {
  if (!emoji) return null;
  return (
    <span className="relative inline-grid h-3.5 w-[18px] shrink-0 place-items-center overflow-hidden border border-[color-mix(in_srgb,var(--admin-theme-text-inverse)_20%,transparent)] bg-[color-mix(in_srgb,var(--admin-theme-text-inverse)_10%,transparent)]" aria-hidden="true">
      <span className="text-[13px] leading-none">{emoji}</span>
      <img
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        src={languageFlagSource(emoji)}
        onError={(event) => event.currentTarget.classList.add('hidden')}
      />
    </span>
  );
}

function languageFlagSource(emoji: string): string {
  const codePoints = [...emoji].map((character) => character.codePointAt(0)!.toString(16)).join('-');
  return `${TWEMOJI_FLAG_BASE_URL}/${codePoints}.svg`;
}

function newContentHref(postType: string): string {
  if (postType === 'page') return '/admin/pages/new';
  if (postType === 'post') return '/admin/posts/new';
  return `/admin/posts/new?post_type=${encodeURIComponent(postType)}`;
}

function UserAvatar({ name, large = false }: { name: string; large?: boolean }) {
  const value = initials(name);
  return (
    <span
              className={`grid shrink-0 place-items-center rounded-[var(--site-control-radius)] bg-[var(--admin-theme-accent-primary)] font-bold text-[var(--admin-theme-text-inverse)] ${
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
