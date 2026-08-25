"use client";

import {
  useAccessibleNetworks,
  useApiInfo,
  useAuthSession,
  useLogout,
} from "@alumnicommons/api-client";
import {
  SiteFormThemeProvider,
  ThemeRegion,
  type ThemeNavigationItem,
  type ThemeSite,
  type ThemeSiteOption,
  type ThemeSurface,
} from "@alumnicommons/ui";
import { SiteLink as Link, useSiteHref } from "@/components/SitePathProvider";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { siteExtensionRegistry } from "@/extensions/registry";
import { useSiteTheme } from "@/themes/useSiteTheme";
import { coreSiteNavigation } from "@/core/site-navigation";
import { usePathname } from "next/navigation";

type SitePath = "/" | "/content" | "/directory" | "/notifications";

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
        url: candidate.url,
        active: candidate.id === info.data?.site_id,
      })),
    ) ??
    (info.data
      ? [
          {
            id: info.data.site_id,
            name: info.data.site_name,
            networkName: info.data.network_name,
            url: info.data.url,
            active: true,
          },
        ]
      : []);
  const navigation: readonly ThemeNavigationItem[] = [
    ...coreSiteNavigation,
    ...theme.navigation,
    ...siteExtensionRegistry.navigation(surface),
  ];

  return { info, session, site, sites, surface, navigation, theme };
}

export function SiteHeader({
  activePath,
  site,
  sites,
  surface,
  navigation,
  userDisplayName,
  logoutPending,
  onLogout,
}: {
  activePath?: SitePath;
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
  surface: ThemeSurface;
  navigation: readonly ThemeNavigationItem[];
  userDisplayName?: string;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const theme = useSiteTheme();
  return (
    <theme.Header
      activePath={activePath ?? ""}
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
  activePath,
  children,
}: {
  activePath?: Exclude<SitePath, "/">;
  children: React.ReactNode;
}) {
  const logout = useLogout();
  const pathname = usePathname() ?? "/";
  const siteHref = useSiteHref();
  const { session, site, sites, surface, navigation, theme } =
    useSitePresentation();
  const user = session.data?.authenticated ? session.data.user : undefined;
  const context = site
    ? { path: pathname, siteHref, site, surface }
    : undefined;

  return (
    <theme.Root surface={surface}>
      <SiteFormThemeProvider adapter={theme.formAdapter}>
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="wp_body_open"
          />
        )}
        {site && (
          <SiteHeader
            activePath={activePath}
            navigation={navigation}
            site={site}
            sites={sites}
            surface={surface}
            userDisplayName={user?.display_name}
            logoutPending={logout.isPending}
            onLogout={() => logout.mutate()}
          />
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
        {site && <theme.Footer site={site} surface={surface} />}
        {context && (
          <ThemeRegion
            context={context}
            registry={siteExtensionRegistry}
            region="wp_footer"
          />
        )}
      </SiteFormThemeProvider>
    </theme.Root>
  );
}
