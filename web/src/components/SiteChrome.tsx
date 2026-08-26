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

export function useSitePresentation() {
  const info = useApiInfo();
  const session = useAuthSession();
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

  return { info, session, site, sites, surface, navigation, theme };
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
  const siteHref = useSiteHref();
  return (
    <theme.Header
      activePath={activePath}
      Link={Link}
      logoutPending={logoutPending}
      navigation={navigation}
      notification={userDisplayName ? <NotificationCenter /> : undefined}
      search={
        surface === "member" ? (
          <ContextSearch activePath={activePath} siteHref={siteHref} />
        ) : undefined
      }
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

function ContextSearch({
  activePath,
  siteHref,
}: {
  activePath: string;
  siteHref: (path: string) => string;
}) {
  const destination = activePath.startsWith("/content")
    ? "/content"
    : "/directory";
  const label = destination === "/content" ? "Search posts" : "Search people";
  return (
    <form action={siteHref(destination)} className="min-w-0 flex-1" method="get" role="search">
      <label className="sr-only" htmlFor="site-context-search">
        {label}
      </label>
      <input
        className="h-9 w-full rounded-md border border-white/10 bg-white/10 px-3 text-sm text-white placeholder:text-white/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        id="site-context-search"
        name="search"
        placeholder={label}
        type="search"
      />
    </form>
  );
}
