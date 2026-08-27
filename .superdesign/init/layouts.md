# Shared layouts

Each section contains the complete source file. The Community theme's `Auth` slot is the rendered layout for `/login`.

## `web/src/app/layout.tsx`

Root application layout and initial request context.

```tsx
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import type { ApiInfo } from '@platform/api-client';
import { parseAdminEnvironment } from '@/lib/adminAccess';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-mono',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const site = parseSiteContext(requestHeaders.get('x-platform-site-context'));
  return {
    title: site?.site_name ?? 'Website',
    description: site
      ? `${site.site_name}, part of ${site.network_name}.`
      : 'Website temporarily unavailable.',
    icons: site?.site_icon_url
      ? { icon: site.site_icon_url, shortcut: site.site_icon_url }
      : undefined,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const siteBasePath = requestHeaders.get('x-platform-site-base-path') || '/';
  const initialSite = parseSiteContext(requestHeaders.get('x-platform-site-context'));
  const initialAdminEnvironment = parseAdminEnvironment(
	requestHeaders.get('x-platform-admin-environment'),
  );
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`h-full bg-[var(--background)] antialiased ${dmSans.variable} ${dmMono.variable}`}
    >
      <body className="flex min-h-screen flex-col overflow-x-hidden">
        <Providers
          siteBasePath={siteBasePath}
          initialSite={initialSite}
          initialAdminEnvironment={initialAdminEnvironment}
        >
          <div className="flex-1 w-full flex flex-col">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}

function parseSiteContext(value: string | null): ApiInfo | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(decodeURIComponent(value)) as ApiInfo;
  } catch {
    return undefined;
  }
}
```

## `web/src/app/providers.tsx`

Client providers and query hydration.

```tsx
'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, type AdminEnvironment, type ApiInfo } from '@platform/api-client';
import { SitePathProvider } from '@/components/SitePathProvider';
import { PublicLocalizationProvider } from '@/components/PublicLocalization';

export function Providers({
  siteBasePath,
  initialSite,
  initialAdminEnvironment,
  children,
}: {
  siteBasePath: string;
  initialSite?: ApiInfo;
  initialAdminEnvironment?: AdminEnvironment;
  children: React.ReactNode;
}) {
  const [queryClient] = React.useState(
    () => {
      const client = new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      });
      if (initialSite) client.setQueryData(queryKeys.info, initialSite);
      if (initialAdminEnvironment) {
        client.setQueryData(queryKeys.adminEnvironment, initialAdminEnvironment);
      }
      return client;
    }
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SitePathProvider basePath={siteBasePath}>
        <PublicLocalizationProvider>{children}</PublicLocalizationProvider>
      </SitePathProvider>
    </QueryClientProvider>
  );
}
```

## `web/src/components/SitePathProvider.tsx`

Site-base-path routing context.

```tsx
'use client';

import Link, { type LinkProps } from 'next/link';
import { createContext, useCallback, useContext, type AnchorHTMLAttributes } from 'react';
import { normalizeSiteBasePath, sitePathHref } from '@/lib/sitePath';

const SitePathContext = createContext('/');

export function SitePathProvider({ basePath, children }: { basePath: string; children: React.ReactNode }) {
  return <SitePathContext.Provider value={normalizeSiteBasePath(basePath)}>{children}</SitePathContext.Provider>;
}

export function useSiteHref() {
  const basePath = useContext(SitePathContext);
  return useCallback((path: string) => sitePathHref(basePath, path), [basePath]);
}

export function useSiteBasePath() {
  return useContext(SitePathContext);
}

export function SiteLink({ href, ...props }: Omit<LinkProps, 'href'> & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const siteHref = useSiteHref();
  return <Link href={siteHref(href)} {...props} />;
}
```

## `web/src/components/SiteChrome.tsx`

Shared public/member site shell.

```tsx
"use client";

import {
  useAccessibleNetworks,
  useApiInfo,
  useAuthSession,
  useLogout,
} from "@platform/api-client";
import {
  SiteFormThemeProvider,
  ThemeRegion,
  ThemeWidgetArea,
  composeSiteNavigation,
  type ThemeNavigationItem,
  type ThemeSite,
  type ThemeSiteOption,
  type ThemeSurface,
} from "@platform/ui";
import { SiteLink as Link, useSiteHref } from "@/components/SitePathProvider";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { siteExtensionRegistry } from "@/extensions/registry";
import { useSiteTheme } from "@/themes/useSiteTheme";
import { coreSiteNavigation } from "@/core/site-navigation";
import { usePathname } from "next/navigation";
import {
  crossSiteLoginURL,
  siteApplicationURL,
} from "@/lib/siteApplicationURL";
import { usePublicLocalization } from "./PublicLocalization";

export function useSitePresentation() {
  const info = useApiInfo();
  const session = useAuthSession();
  const { locale, translate: __ } = usePublicLocalization();
  const accessibleNetworks = useAccessibleNetworks({
    enabled: session.data?.authenticated === true,
  });
  const theme = useSiteTheme();
  const surface: ThemeSurface = session.data?.authenticated
    ? "member"
    : "public";
  const site: ThemeSite | undefined = info.data
    ? {
        iconUrl: info.data.site_icon_url ?? undefined,
        networkName: info.data.network_name,
        siteName: info.data.site_name,
      }
    : undefined;
  const sites: readonly ThemeSiteOption[] =
    accessibleNetworks.data?.items.flatMap((network) =>
      network.sites.map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        networkName: network.name,
        href:
          candidate.id === info.data?.site_id
            ? siteApplicationURL(candidate.url, "/")
            : crossSiteLoginURL(candidate.url, info.data?.url ?? candidate.url, "/"),
        active: candidate.id === info.data?.site_id,
      })),
    ) ??
    (info.data
      ? [
          {
            id: info.data.site_id,
            name: info.data.site_name,
            networkName: info.data.network_name,
            href: siteApplicationURL(info.data.url, "/"),
            active: true,
          },
        ]
      : []);
  const navigation: readonly ThemeNavigationItem[] = composeSiteNavigation(
    coreSiteNavigation,
    siteExtensionRegistry.navigation(surface),
    surface,
  );

  return { info, session, site, sites, surface, navigation: navigation.map((item) => ({ ...item, label: __(item.label) })), theme, locale, __ };
}

export function SiteHeader({
  site,
  sites,
  surface,
  navigation,
  userDisplayName,
  logoutPending,
  onLogout,
}: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
  surface: ThemeSurface;
  navigation: readonly ThemeNavigationItem[];
  userDisplayName?: string;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const theme = useSiteTheme();
  const activePath = usePathname() ?? "/";
  return (
    <theme.Header
      activePath={activePath}
      Link={Link}
      logoutPending={logoutPending}
      navigation={navigation}
      notification={userDisplayName ? <NotificationCenter /> : undefined}
      site={site}
      sites={sites}
      surface={surface}
      userDisplayName={userDisplayName}
      onLogout={onLogout}
    />
  );
}

export function SitePageChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const logout = useLogout();
  const pathname = usePathname() ?? "/";
  const siteHref = useSiteHref();
  const { info, session, site, sites, surface, navigation, theme } =
    useSitePresentation();
  const user = session.data?.authenticated ? session.data.user : undefined;
  const context = site
    ? { path: pathname, siteHref, site, surface }
    : undefined;

  if (info.isLoading || session.isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 px-6" aria-busy="true">
        <div className="w-full max-w-6xl space-y-4" role="status">
          <div className="h-12 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-48 animate-pulse rounded-xl bg-slate-200" />
          <span className="sr-only">Loading Site…</span>
        </div>
      </main>
    );
  }

  return (
    <theme.Root surface={surface}>
      <SiteFormThemeProvider adapter={theme.formAdapter}>
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="platform_body_open"
          />
        )}
        {site && (
          <>
            {context && (
              <ThemeRegion
                context={context}
                registry={siteExtensionRegistry}
                region="header.before"
              />
            )}
            <SiteHeader
              navigation={navigation}
              site={site}
              sites={sites}
              surface={surface}
              userDisplayName={user?.display_name}
              logoutPending={logout.isPending}
              onLogout={() => logout.mutate()}
            />
            {context && (
              <ThemeRegion
                context={context}
                registry={siteExtensionRegistry}
                region="header.after"
              />
            )}
          </>
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="content.before"
          />
        )}
        {children}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="content.after"
          />
        )}
        {logout.error && (
          <p
            className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-lg"
            role="alert"
          >
            We could not sign you out. Please try again.
          </p>
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="footer.before"
          />
        )}
        {site && (
          <theme.Footer
            site={site}
            surface={surface}
            widgets={
              context && theme.widgetAreas.some(({ id }) => id === "public.footer") ? (
                <ThemeWidgetArea
                  context={context}
                  registry={siteExtensionRegistry}
                  sidebarId="public.footer"
                />
              ) : undefined
            }
          />
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="footer.after"
          />
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="platform_footer"
          />
        )}
      </SiteFormThemeProvider>
    </theme.Root>
  );
}
```

## `web/src/components/admin-v2/AdminShell.tsx`

Shared administration shell.

```tsx
'use client';

/* eslint-disable @next/next/no-img-element -- Canonical Site icons can be served by any configured tenant host. */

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
} from '@platform/api-client';
import {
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
import { ThemeRegion } from '@platform/ui';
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
import { useAdminLanguageSelection } from './adminLanguageContext';
import { AdminLocalizationProvider, adminTranslator } from './adminLocalization';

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
  database: Database,
};

const TWEMOJI_FLAG_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg';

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
  const siteSettings = useSiteSettings({ retry: false });
  const postTypes = useAdminPostTypes({ enabled: area === 'site' });
  const pendingComments = useAdminComments(
    { status: 'pending', limit: 1, offset: 0 },
    { enabled: area === 'site', retry: false },
  );
  const enabledPlugins = useAllAdminPlugins(
    { scope_type: area, state: 'enabled' },
    { retry: false },
  );
  const logout = useLogout({
    onSuccess: () => window.location.assign(siteHref('/')),
  });
  const commentsForbidden = (
    pendingComments.error instanceof ApiError
    && [401, 403].includes(pendingComments.error.status)
  );
  const commentsVisible = pendingComments.isFetched && !commentsForbidden;
  const navigation = useMemo(() => area === 'platform'
    ? createPlatformAdminNavigation(profileEnabled, enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [])
    : area === 'network'
      ? createNetworkAdminNavigation(profileEnabled, membershipsEnabled, enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [])
      : createSiteAdminNavigation(
          postTypes.data?.items ?? [],
          enabledPlugins.data?.items.map((plugin) => plugin.plugin_key) ?? [],
        ).filter((item) => commentsVisible || item.destination !== 'comments'), [
          area,
          commentsVisible,
          enabledPlugins.data?.items,
          membershipsEnabled,
          postTypes.data?.items,
          profileEnabled,
        ]);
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
  const { language: activeLanguage, selectLanguage } = useAdminLanguageSelection({
    languages: toolbarLanguages,
    primaryLocale: siteSettings.data?.primary_locale ?? null,
    siteID: environment.site_id,
  });
  const adminLocale = activeLanguage?.locale ?? siteSettings.data?.primary_locale ?? 'en';
  const languageCatalog = useLanguageCatalog(adminLocale, { enabled: adminLocale !== 'en' });
  const catalogMessages = languageCatalog.data?.messages;
  const __ = useMemo(() => adminTranslator(adminLocale, catalogMessages), [adminLocale, catalogMessages]);

  useEffect(() => {
    const previousLanguage = document.documentElement.lang;
    document.documentElement.lang = adminLocale;
    return () => {
      document.documentElement.lang = previousLanguage;
    };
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
      || __(item.label).toLowerCase().includes(query)
    ));
  }, [navigation, searchQuery, __]);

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
        setToolbarMenu(null);
        setActiveNetworkID(null);
      }
    };
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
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
      <nav className="flex-1 overflow-y-auto py-2" aria-label={__(`${area === 'platform' ? 'Platform' : area === 'network' ? 'Network' : 'Site'} administration`)}>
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
                      prefetch={false}
                      aria-current={active ? 'page' : undefined}
                      aria-label={navigationItem.destination === 'comments' && pendingCommentCount > 0
                        ? `${__('Comments')} (${pendingCommentCount})`
                        : undefined}
                      title={!mobile && collapsed ? __(label) : undefined}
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
                        {__(label)}
                      </span>
                      {navigationItem.destination === 'comments' && pendingCommentCount > 0 && (!collapsed || mobile) && (
                        <span
                          className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-[#d63638] px-1.5 text-[10px] font-semibold leading-5 text-white"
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
                              prefetch={false}
                              aria-current={childCurrent ? 'page' : undefined}
                              onClick={() => setMobileOpen(false)}
                              className={`flex min-h-7 items-center bg-[#2c3338] py-1 pl-10 pr-3 text-xs text-white hover:text-[var(--teal-200)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] ${childCurrent ? 'font-semibold' : 'font-normal'}`}
                            >
                              {__(child.label)}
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
    <AdminLocalizationProvider locale={adminLocale} messages={catalogMessages}>
    <div lang={adminLocale} className="admin-shell flex h-full min-h-0 flex-col bg-[var(--surface-2)]">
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
        {__('Skip to main content')}
      </a>
      <a
        href="#admin-toolbar"
        className="sr-only z-[60] bg-white px-3 py-2 text-sm text-[var(--teal-700)] focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        {__('Skip to toolbar')}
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
          aria-label={__('Open navigation')}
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
            aria-label={__('My Networks')}
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'networks'}
            className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
            onClick={() => toggleToolbarMenu('networks')}
          >
            <Network size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{__('My Networks')}</span>
          </button>
          {toolbarMenu === 'networks' && (
          <div role="menu" aria-label={__('My Networks')} className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] py-1 text-[#f0f0f1] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-72">
            {accessibleNetworks.isLoading ? (
              <p className="px-3 py-2 text-xs text-[#c3c4c7]" role="status">{__('Loading Networks…')}</p>
            ) : accessibleNetworks.error ? (
              <div className="px-3 py-2">
                <p className="text-xs text-red-300">{__('Networks unavailable.')}</p>
                <button
                  type="button"
                  className="mt-1 text-xs text-[var(--teal-200)] hover:underline"
                  onClick={() => accessibleNetworks.refetch()}
                >
                  {__('Try again')}
                </button>
              </div>
            ) : accessibleNetworks.data?.items.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#c3c4c7]">{__('No active Networks.')}</p>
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
                            <p className="px-3 py-2 text-xs text-[#a7aaad]">{__('No active Sites.')}</p>
                          )}
                          {network.can_administer && networkAdminSite && (
                            <a
                              role="menuitem"
                              href={adminSiteTarget(networkAdminSite, environment.site_url, '/admin/network')}
                              className="mt-1 flex h-8 items-center gap-2 border-t border-white/10 px-3 pt-1 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <SettingsIcon size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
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
                              className="flex h-8 items-center gap-2 px-3 text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
                              onClick={closeToolbarMenu}
                            >
                              <ShieldCheck size={16} className="shrink-0 text-[#a7aaad]" aria-hidden="true" />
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
        <Link
          href="/admin/posts/new"
          className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white sm:h-8 sm:px-3"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="hidden sm:inline">{__('New')}</span>
        </Link>
        <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('search')}>
          <button
            type="button"
            aria-label={__('Search administration')}
            aria-haspopup="dialog"
            aria-expanded={toolbarMenu === 'search'}
            className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
            onClick={() => toggleToolbarMenu('search')}
          >
            <Search size={16} aria-hidden="true" />
            <span className="hidden md:inline">{__('Search')}</span>
            <kbd className="hidden font-sans text-[11px] text-[#a7aaad] lg:inline">Ctrl+K</kbd>
          </button>
          {toolbarMenu === 'search' && (
            <div role="dialog" aria-label={__('Search administration')} className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] p-2 shadow-xl sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-72">
              <label className="sr-only" htmlFor="admin-toolbar-search">{__('Search administration')}</label>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#646970]" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  id="admin-toolbar-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={__('Search administration')}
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
                    {__(item.label)}
                  </Link>
                )) : (
                  <p className="px-2 py-2 text-xs text-[#a7aaad]">{__('No matching admin page.')}</p>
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
            className="relative grid h-11 min-w-11 place-items-center px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:min-w-8"
          >
            <MessageSquareText size={16} aria-hidden="true" />
            {pendingCommentCount > 0 && (
              <span aria-hidden="true" className="absolute right-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[#d63638] px-1 text-[9px] font-semibold leading-4 text-white sm:-right-1 sm:-top-1">
                {pendingCommentCount > 99 ? '99+' : pendingCommentCount}
              </span>
            )}
          </Link>
        )}

        {toolbarLanguages.length > 1 && (
          <div className="relative h-11 sm:h-8" {...toolbarMenuEvents('languages')}>
            <button
              type="button"
              aria-label={__('Content language')}
              aria-haspopup="menu"
              aria-expanded={toolbarMenu === 'languages'}
              className="flex h-11 items-center gap-1.5 px-2 text-xs text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8 sm:px-3"
              onClick={() => toggleToolbarMenu('languages')}
            >
              <LanguageFlag emoji={activeLanguage?.flag_emoji} />
              <span className="hidden lg:inline">{__(activeLanguage?.name ?? 'Languages')}</span>
              <span className="hidden text-[10px] uppercase tracking-wide text-[#a7aaad] sm:inline">{activeLanguage?.locale}</span>
            </button>
            {toolbarMenu === 'languages' && (
              <div role="menu" aria-label={__('Content language')} className="fixed left-2 right-2 top-11 z-50 border border-[#3c434a] bg-[#2c3338] py-1 text-[#f0f0f1] shadow-[0_3px_5px_rgba(0,0,0,0.2)] sm:absolute sm:left-0 sm:right-auto sm:top-8 sm:w-48">
                <p className="border-b border-white/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#a7aaad]">{__('Manage content in')}</p>
                {toolbarLanguages.map((language) => (
                  <button
                    key={language.language_key}
                    type="button"
                    role="menuitem"
                    aria-current={activeLanguage?.locale === language.locale ? 'true' : undefined}
                    className="flex h-8 w-full items-center justify-between gap-3 px-3 text-left text-xs text-[#c3c4c7] hover:bg-[#1d2327] hover:text-white focus:bg-[#1d2327] focus:text-white focus:outline-none"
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
                    <span className="text-[10px] uppercase text-[#a7aaad]">{language.locale}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="ml-auto h-11 sm:h-8">
          <NotificationCenter
            admin
            translate={__}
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
            aria-label={__('Account')}
            aria-haspopup="menu"
            aria-expanded={toolbarMenu === 'account'}
            className="flex h-11 items-center gap-2 px-2.5 text-xs text-[#f0f0f1] hover:bg-[#2c3338] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-500)] sm:h-8"
            onClick={() => toggleToolbarMenu('account')}
          >
            <span className="hidden max-w-44 truncate sm:inline">
              {__('Howdy,')} <strong>{environment.user.display_name}</strong>
            </span>
            <UserAvatar name={environment.user.display_name} />
          </button>
          {toolbarMenu === 'account' && (
          <div role="menu" aria-label={__('Account')} className="absolute right-0 top-11 z-50 w-72 border border-[#3c434a] bg-[#2c3338] p-3 text-[#f0f0f1] shadow-xl sm:top-8">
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
                {__(logout.isPending ? 'Signing out…' : 'Sign out')}
              </button>
              {logout.error && (
                <p className="px-2 pb-1 text-xs text-red-300" role="alert">
                  {__('Sign out failed. Try again.')}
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
              aria-label={__('Close navigation')}
              className="absolute inset-0 bg-slate-950/60"
              type="button"
              onClick={() => setMobileOpen(false)}
            />
            <aside
              ref={mobileNavigationRef}
              id="mobile-admin-navigation"
              aria-label={__('Mobile administration')}
              aria-modal="true"
              role="dialog"
              className="relative h-full w-64 shadow-2xl"
            >
              <button
                type="button"
                aria-label={__('Close navigation')}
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
          {enabledPlugins.error && (
            <div className="mx-4 mt-4 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="alert">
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
            registry={siteExtensionRegistry}
            region="admin.content.after"
          />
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
              registry={siteExtensionRegistry}
              region="admin.footer"
            />
          </footer>
        </div>
      </div>
    </div>
    </AdminLocalizationProvider>
  );
}

function LanguageFlag({ emoji }: { emoji?: string }) {
  if (!emoji) return null;
  return (
    <span className="relative inline-grid h-3.5 w-[18px] shrink-0 place-items-center overflow-hidden border border-white/20 bg-white/10" aria-hidden="true">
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
```

## `themes/community/src/theme.tsx`

Community theme layouts, including the member authentication frame.

```tsx
import type { ReactNode } from "react";
import {
  ChevronDown,
  Home as HomeIcon,
  Menu,
  Network as NetworkIcon,
} from "lucide-react";
import { publicFormAdapter } from "@platform/ui";
import {
  SITE_THEME_SLOT_API_VERSION,
  type SiteThemeDefinition,
  type ThemeLink,
  type ThemeNavigationItem,
  type ThemePostSummary,
  type ThemePublicHomeContent,
  type ThemeSite,
  type ThemeSiteOption,
  type ThemeSurface,
} from "@platform/ui/site-theme";
import communityThemeManifest from "../manifest.json" with { type: "json" };
import { communityBlockTheme } from "./block-theme.tsx";

const menuLocations = Object.freeze([
  { id: "primary", label: "Primary navigation" },
  { id: "network", label: "Network navigation" },
  { id: "utility", label: "Utility navigation" },
  { id: "special", label: "Highlighted member action" },
]);
const widgetAreas = Object.freeze([
  { id: "member.right", label: "Member right rail" },
  { id: "public.footer", label: "Public footer" },
]);

function Root({
  children,
  surface,
}: {
  children: ReactNode;
  surface: ThemeSurface;
}) {
  return (
    <div
      className={`site-theme-community flex min-h-screen flex-col text-slate-950 ${surface === "member" ? "bg-[#f3f5f7]" : "bg-[#fffdf9]"}`}
      data-site-surface={surface}
      data-site-theme={communityThemeManifest.key}
    >
      {children}
    </div>
  );
}

function Header(props: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
  surface: ThemeSurface;
  activePath: string;
  navigation: readonly ThemeNavigationItem[];
  userDisplayName?: string;
  notification?: ReactNode;
  search?: ReactNode;
  logoutPending: boolean;
  onLogout: () => void;
  Link: ThemeLink;
}) {
  return props.surface === "member" ? (
    <MemberHeader {...props} />
  ) : (
    <PublicHeader {...props} />
  );
}

function PublicHeader({
  site,
  activePath,
  navigation,
  userDisplayName,
  Link,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "public").filter(
    (item) => item.slot === "primary",
  );
  return (
    <header className="sticky top-0 z-40 border-b border-[#e4ded1] bg-[#fffdf9]/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-[1180px] items-center gap-4 px-4 sm:px-6">
        <Brand Link={Link} site={site} tone="public" />
        <nav
          aria-label="Site navigation"
          className="ml-auto hidden items-stretch self-stretch md:flex"
        >
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={
                pathIsActive(activePath, item.href) ? "page" : undefined
              }
              className={`inline-flex min-w-20 items-center justify-center border-b-2 px-3 text-sm font-semibold transition-colors ${pathIsActive(activePath, item.href) ? "border-[#ef7b22] text-[#102e4a]" : "border-transparent text-slate-600 hover:text-[#102e4a]"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {userDisplayName ? (
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#d9d1c3] bg-white px-3 text-sm font-semibold text-[#102e4a]"
            >
              <Avatar name={userDisplayName} />
              <span className="hidden sm:inline">Member area</span>
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-[#102e4a]"
              >
                Sign in
              </Link>
              <Link
                href="/login"
                className="hidden min-h-10 items-center rounded-full bg-[#ef7b22] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#d96815] sm:inline-flex"
              >
                Sign in to participate
              </Link>
            </>
          )}
          <details className="relative md:hidden">
            <summary
              className="grid size-10 cursor-pointer list-none place-items-center rounded-full border border-[#d9d1c3] text-[#102e4a]"
              aria-label="Open site menu"
            >
              <Menu className="size-5" aria-hidden="true" />
            </summary>
            <nav
              className="absolute right-0 top-12 w-56 rounded-xl border border-[#ded7ca] bg-white p-2 shadow-xl"
              aria-label="Mobile site navigation"
            >
              {items.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-[#f6f1e8]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

function MemberHeader({
  site,
  sites,
  activePath,
  navigation,
  userDisplayName,
  notification,
  search,
  logoutPending,
  onLogout,
  Link,
}: Parameters<typeof Header>[0]) {
  const items = visibleNavigation(navigation, "member");
  const primaryItems = items.filter(
    (item) => item.slot === "primary" || item.slot === "network",
  );
  const specialItems = items.filter((item) => item.slot === "special");
  const activeNetwork = networkDestination(items, activePath);
  return (
    <header className="sticky top-0 z-40 text-white shadow-sm">
      <div className="bg-[#102e4a]">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-2 px-3 sm:px-5">
          <Brand Link={Link} site={site} tone="member" compact />
          <SiteSwitcher site={site} sites={sites} />
          <div className="hidden min-w-40 max-w-sm flex-1 md:flex">
            {search}
          </div>
          <div className="min-w-0 flex-1 md:hidden" />
          <nav
            aria-label="Member navigation"
            className="ml-auto hidden h-full items-stretch sm:flex"
          >
            {primaryItems.map((item) => (
              <MemberNavLink
                key={item.key}
                activePath={activePath}
                item={item}
                Link={Link}
              />
            ))}
          </nav>
          <div className="flex items-center gap-1 border-l border-white/15 pl-2">
            {notification && (
              <div className="grid size-9 place-items-center">
                {notification}
              </div>
            )}
            <details className="group relative">
              <summary
                className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 hover:bg-white/10"
                aria-label="Open account menu"
              >
                <Avatar name={userDisplayName ?? site.siteName} />
                <ChevronDown
                  className="size-3.5 text-white/70"
                  aria-hidden="true"
                />
              </summary>
              <div className="absolute right-0 top-12 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
                <div className="flex items-center gap-3 border-b border-slate-100 p-2.5">
                  <Avatar name={userDisplayName ?? site.siteName} large />
                  <div className="min-w-0">
                    <strong className="block truncate text-sm">
                      {userDisplayName ?? "Member"}
                    </strong>
                    <span className="text-xs text-slate-500">
                      View your account
                    </span>
                  </div>
                </div>
                <button
                  className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  disabled={logoutPending}
                  type="button"
                  onClick={onLogout}
                >
                  Sign out
                </button>
              </div>
            </details>
            {specialItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className="hidden min-h-9 items-center rounded-md bg-[#ef7b22] px-3 text-xs font-bold text-white hover:bg-[#d96815] lg:inline-flex"
              >
                {item.label}
              </Link>
            ))}
            <details className="relative sm:hidden">
              <summary
                className="grid size-10 cursor-pointer list-none place-items-center rounded-md hover:bg-white/10"
                aria-label="Open member menu"
              >
                <Menu className="size-5" aria-hidden="true" />
              </summary>
              <nav
                className="absolute right-0 top-12 w-64 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl"
                aria-label="Mobile member navigation"
              >
                {primaryItems.map((item) => (
                  <NestedMobileItem key={item.key} item={item} Link={Link} />
                ))}
              </nav>
            </details>
          </div>
        </div>
      </div>
      {activeNetwork && (
        <div className="border-b border-slate-200 bg-white text-slate-800">
          <div className="mx-auto flex h-11 max-w-[1180px] items-center gap-3 px-3 sm:px-5">
            <details className="relative">
              <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-2 text-sm font-bold text-[#102e4a] hover:bg-slate-100">
                {activeNetwork.label}
                <ChevronDown className="size-4" aria-hidden="true" />
              </summary>
              <div className="absolute left-0 top-10 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {flattenNetworkItems(items).map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={
                      pathIsActive(activePath, item.href) ? "page" : undefined
                    }
                    className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </details>
            <span className="truncate text-xs text-slate-500">
              {activeNetwork.href === "/directory"
                ? "People in this Network"
                : `Browse ${activeNetwork.label.toLowerCase()}`}
            </span>
            <div className="ml-auto flex min-w-0 max-w-xs flex-1 md:hidden">
              {search}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function Brand({
  Link,
  site,
  tone,
  compact = false,
}: {
  Link: ThemeLink;
  site: ThemeSite;
  tone: "public" | "member";
  compact?: boolean;
}) {
  return (
    <Link
      href="/"
      className={`flex min-w-0 items-center gap-2.5 ${compact ? "max-w-44" : "max-w-[19rem]"}`}
    >
      <span
        className={`grid shrink-0 place-items-center overflow-hidden rounded-lg font-black ${compact ? "size-9 text-[11px]" : "size-10 text-xs"} ${tone === "member" ? "bg-white text-[#102e4a]" : "bg-[#102e4a] text-white"}`}
      >
        {site.iconUrl ? (
          <img alt="" className="size-full object-cover" src={site.iconUrl} />
        ) : (
          initials(site.siteName)
        )}
      </span>
      <span className={`min-w-0 ${compact ? "hidden xl:block" : "block"}`}>
        <strong className="block truncate text-sm leading-4">
          {site.siteName}
        </strong>
        {!compact && (
          <span
            className={`mt-0.5 block truncate text-[10px] font-semibold uppercase tracking-[0.16em] ${tone === "member" ? "text-white/60" : "text-[#ef7b22]"}`}
          >
            {site.networkName}
          </span>
        )}
      </span>
    </Link>
  );
}

function SiteSwitcher({
  site,
  sites,
}: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
}) {
  return (
    <details className="relative">
      <summary className="flex min-h-9 max-w-44 cursor-pointer list-none items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 text-xs font-semibold hover:bg-white/10">
        <span className="truncate">{site.siteName}</span>
        <ChevronDown
          className="size-3.5 shrink-0 text-white/70"
          aria-hidden="true"
        />
      </summary>
      <div className="absolute left-0 top-11 w-72 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Switch Site
        </p>
        {sites.map((option) => (
          <a
            key={option.id}
            href={option.href}
            aria-current={option.active ? "page" : undefined}
            className={`block rounded-lg px-3 py-2 ${option.active ? "bg-blue-50 text-[#0a66c2]" : "hover:bg-slate-50"}`}
          >
            <strong className="block truncate text-sm">{option.name}</strong>
            <span className="block truncate text-xs text-slate-500">
              {option.networkName}
            </span>
          </a>
        ))}
      </div>
    </details>
  );
}

function MemberNavLink({
  item,
  activePath,
  Link,
}: {
  item: ThemeNavigationItem;
  activePath: string;
  Link: ThemeLink;
}) {
  const active =
    pathIsActive(activePath, item.href) ||
    item.children?.some((child) => pathIsActive(activePath, child.href));
  const Icon = item.key === "core.home" ? HomeIcon : NetworkIcon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-w-20 flex-col items-center justify-center border-b-2 px-2 text-[11px] font-semibold ${active ? "border-white text-white" : "border-transparent text-white/70 hover:text-white"}`}
    >
      <Icon className="mb-0.5 size-[19px]" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

function NestedMobileItem({
  item,
  Link,
}: {
  item: ThemeNavigationItem;
  Link: ThemeLink;
}) {
  if (!item.children?.length)
    return (
      <Link
        href={item.href}
        className="block rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
      >
        {item.label}
      </Link>
    );
  return (
    <details>
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">
        {item.label}
        <ChevronDown className="size-4" />
      </summary>
      <div className="ml-2 border-l border-slate-200 pl-2">
        {item.children.map((child) => (
          <Link
            key={child.key}
            href={child.href}
            className="block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            {child.label}
          </Link>
        ))}
      </div>
    </details>
  );
}

function Footer({
  site,
  surface,
  widgets,
}: {
  site: ThemeSite;
  surface: ThemeSurface;
  widgets?: ReactNode;
}) {
  if (surface === "member")
    return (
      <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
        {widgets}
        {site.siteName} · Powered by Platform
      </footer>
    );
  return (
    <footer className="mt-auto bg-[#102e4a] px-4 py-10 text-center text-sm text-white/70">
      {widgets}
      <strong className="block text-white">{site.siteName}</strong>
      <span className="mt-1 block">Connected through {site.networkName}</span>
    </footer>
  );
}

function Home(props: {
  site: ThemeSite;
  surface: ThemeSurface;
  viewerDisplayName?: string;
  navigation: readonly ThemeNavigationItem[];
  posts: readonly ThemePostSummary[];
  postsState: ReactNode;
  publicContent: ThemePublicHomeContent;
  Link: ThemeLink;
  rightRail?: ReactNode;
}) {
  return props.surface === "member" ? (
    <MemberHome {...props} />
  ) : (
    <PublicHome {...props} />
  );
}

function PublicHome({
  posts,
  postsState,
  publicContent,
  Link,
}: Parameters<typeof Home>[0]) {
  return (
    <main>
      <section className="border-b border-[#e5ddcf] bg-[#f6f0e5]">
        <div className="mx-auto grid max-w-[1180px] gap-7 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)] lg:py-16">
          <div className="self-center">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#ef7b22]">
              {publicContent.eyebrow}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-[-0.035em] text-[#102e4a] sm:text-5xl">
              {publicContent.title}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-650">
              {publicContent.description}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href={publicContent.primaryAction.href}
                className="inline-flex min-h-11 items-center rounded-full bg-[#ef7b22] px-5 text-sm font-bold text-white hover:bg-[#d96815]"
              >
                {publicContent.primaryAction.label}
              </Link>
              <Link
                href={publicContent.secondaryAction.href}
                className="inline-flex min-h-11 items-center rounded-full border border-[#102e4a]/25 bg-white px-5 text-sm font-bold text-[#102e4a] hover:bg-white/70"
              >
                {publicContent.secondaryAction.label}
              </Link>
            </div>
          </div>
          <div className="rounded-2xl bg-[#102e4a] p-6 text-white shadow-[0_18px_45px_rgba(16,46,74,0.18)]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#f5a25f]">
              {publicContent.featureEyebrow}
            </p>
            <h2 className="mt-3 text-2xl font-bold">
              {publicContent.featureTitle}
            </h2>
            <p className="mt-8 border-t border-white/15 pt-4 text-sm leading-6 text-white/70">
              {publicContent.featureDescription}
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#ef7b22]">
              {publicContent.updatesEyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black text-[#102e4a]">
              {publicContent.updatesTitle}
            </h2>
          </div>
          <Link
            href={publicContent.updatesAction.href}
            className="text-sm font-bold text-[#0a66c2] hover:underline"
          >
            {publicContent.updatesAction.label}
          </Link>
        </div>
        {postsState}
        {posts.length > 0 && (
          <Collection>
            {posts.map((post) => (
              <Card
                key={post.id}
                eyebrow={post.type}
                title={post.title}
                description={post.body}
                metadata={post.publishedLabel || post.status}
              />
            ))}
          </Collection>
        )}
      </section>
    </main>
  );
}

function MemberHome({
  site,
  viewerDisplayName,
  navigation,
  posts,
  postsState,
  Link,
  rightRail,
}: Parameters<typeof Home>[0]) {
  const items = visibleNavigation(navigation, "member");
  return (
    <main className="mx-auto grid w-full max-w-[1180px] flex-1 items-start gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[220px_minmax(0,1fr)_250px]">
      <aside
        className="hidden space-y-3 lg:sticky lg:top-[4.5rem] lg:block"
        aria-label="Member shortcuts"
      >
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="h-14 bg-gradient-to-r from-[#102e4a] to-[#1f6687]" />
          <div className="px-4 pb-4 text-center">
            <div className="-mt-7 flex justify-center">
              <Avatar name={viewerDisplayName ?? site.siteName} extraLarge />
            </div>
            <strong className="mt-2 block text-sm">
              {viewerDisplayName ?? "Member"}
            </strong>
            <span className="mt-1 block text-xs text-slate-500">
              {site.siteName}
            </span>
          </div>
        </section>
        <nav
          className="rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
          aria-label="Member menu"
        >
          {items.map((item) =>
            item.children?.length ? (
              <details key={item.key}>
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">
                  <span className="flex items-center gap-2">
                    <NetworkIcon className="size-4 text-slate-500" />
                    {item.label}
                  </span>
                  <ChevronDown className="size-4 text-slate-400" />
                </summary>
                <div className="ml-5 border-l border-slate-200 pl-2">
                  {item.children.map((child) => (
                    <Link
                      key={child.key}
                      href={child.href}
                      className="block rounded-md px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-[#0a66c2]"
                    >
                      {child.label}
                    </Link>
                  ))}
                </div>
              </details>
            ) : (
              <Link
                key={item.key}
                href={item.href}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50"
              >
                <HomeIcon className="size-4 text-slate-500" />
                {item.label}
              </Link>
            ),
          )}
        </nav>
      </aside>
      <section className="min-w-0" aria-label="Home feed">
        <details className="mb-3 rounded-xl border border-slate-200 bg-white shadow-xs lg:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 text-sm font-bold">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <span className="min-w-0 flex-1 truncate">
              {viewerDisplayName ?? "Member"}
            </span>
            <ChevronDown className="size-4 text-slate-500" aria-hidden="true" />
          </summary>
          <nav className="border-t border-slate-100 p-2" aria-label="Member menu">
            {items.map((item) => (
              <NestedMobileItem key={item.key} item={item} Link={Link} />
            ))}
          </nav>
        </details>
        <div className="mb-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-3">
            <Avatar name={viewerDisplayName ?? site.siteName} />
            <div>
              <h1 className="text-sm font-bold">Home</h1>
              <p className="text-xs text-slate-500">
                Updates from your Site and Network
              </p>
            </div>
          </div>
        </div>
        {postsState}
        <div className="space-y-3">
          {posts.map((post) => (
            <article
              key={post.id}
              className="rounded-xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex items-start gap-3 px-4 pt-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#102e4a] text-xs font-black text-white">
                  {initials(site.siteName)}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-sm">
                    {site.siteName}
                  </strong>
                  <span className="block text-xs text-slate-500">
                    {post.publishedLabel || post.status}
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <h2 className="text-base font-bold text-slate-950">
                  {post.title}
                </h2>
                <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {post.body}
                </p>
              </div>
              <div className="border-t border-slate-100 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {post.type}
              </div>
            </article>
          ))}
        </div>
      </section>
      <aside
        className="hidden space-y-3 lg:sticky lg:top-[4.5rem] lg:block"
        aria-label="Important information"
      >
        {rightRail}
      </aside>
    </main>
  );
}

function Page({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-[1180px] flex-1 px-3 py-5 sm:px-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#102e4a]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-slate-600">{description}</p>
          )}
        </div>
        {action}
      </header>
      {children}
    </main>
  );
}

function Collection({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>
  );
}

function Card({
  eyebrow,
  title,
  description,
  metadata,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  metadata?: ReactNode;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      {eyebrow && (
        <div className="text-[11px] font-bold uppercase tracking-[0.13em] text-[#0a66c2]">
          {eyebrow}
        </div>
      )}
      <h2 className="mt-2 text-base font-bold text-slate-950">{title}</h2>
      {description && (
        <div className="mt-2 line-clamp-5 text-sm leading-6 text-slate-600">
          {description}
        </div>
      )}
      {metadata && (
        <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {metadata}
        </div>
      )}
    </article>
  );
}

function Pagination({
  label,
  previous,
  next,
}: {
  label: string;
  previous: ReactNode;
  next: ReactNode;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600"
    >
      <span className="mr-auto">{label}</span>
      {previous}
      {next}
    </nav>
  );
}

function Auth({
  siteName,
  children,
}: {
  siteName: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-screen bg-[#102e4a] lg:grid-cols-[minmax(0,0.9fr)_minmax(30rem,1.1fr)]">
      <section className="hidden place-items-center p-12 text-white lg:grid">
        <div className="max-w-md">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#f5a25f]">
            Platform
          </p>
          <h1 className="mt-4 text-4xl font-black tracking-tight">
            Welcome back to your alumni community.
          </h1>
          <p className="mt-5 leading-7 text-white/70">
            Connect with people and updates from {siteName}.
          </p>
        </div>
      </section>
      <section
        className="flex min-h-screen items-start justify-center bg-white px-4 py-8 sm:px-10 lg:items-center"
        aria-label={`Sign in to ${siteName}`}
      >
        <div className="w-full max-w-[450px]">
          <div className="mb-6 flex items-center gap-3 border-b border-slate-200 pb-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#102e4a] text-sm font-black text-white">
              {initials(siteName)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                Member sign in
              </p>
              <p className="mt-0.5 truncate text-base font-semibold">
                {siteName}
              </p>
            </div>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

function Avatar({
  name,
  large = false,
  extraLarge = false,
}: {
  name: string;
  large?: boolean;
  extraLarge?: boolean;
}) {
  const size = extraLarge
    ? "size-14 border-4 border-white text-sm"
    : large
      ? "size-11 text-xs"
      : "size-8 text-[10px]";
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full bg-[#dce8f2] font-black text-[#102e4a] ${size}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function visibleNavigation(
  items: readonly ThemeNavigationItem[],
  surface: ThemeSurface,
): readonly ThemeNavigationItem[] {
  return items.filter((item) => item.surfaces.includes(surface));
}
function flattenNetworkItems(
  items: readonly ThemeNavigationItem[],
): readonly ThemeNavigationItem[] {
  return items
    .filter((item) => item.slot === "network")
    .flatMap((item) => (item.children?.length ? item.children : [item]));
}
function networkDestination(
  items: readonly ThemeNavigationItem[],
  activePath: string,
): ThemeNavigationItem | undefined {
  return flattenNetworkItems(items).find((item) =>
    pathIsActive(activePath, item.href),
  );
}
function pathIsActive(activePath: string, href: string): boolean {
  return href === "/"
    ? activePath === "/"
    : activePath === href || activePath.startsWith(`${href}/`);
}
function initials(value: string): string {
  return (
    value
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "AC"
  );
}

export const communitySiteTheme: SiteThemeDefinition = Object.freeze({
  key: communityThemeManifest.key,
  slotApiVersion: SITE_THEME_SLOT_API_VERSION,
  blockTheme: communityBlockTheme,
  formAdapter: publicFormAdapter,
  menuLocations,
  widgetAreas,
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
```
