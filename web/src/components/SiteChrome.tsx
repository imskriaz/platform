"use client";

import {
  useAccessibleNetworks,
  useApiInfo,
  useAuthSession,
  useLogout,
  usePublicSitePresentation,
  useBlockTypes,
} from "@platform/api-client";
import {
  SiteFormThemeProvider,
  ThemeRegion,
  ThemeWidgetArea,
  ErrorState,
  LoadingState,
  composeSiteNavigation,
  effectiveSiteExtensionRegistry,
  type ThemeNavigationItem,
  type ThemeSite,
  type ThemeSiteOption,
  type ThemeSurface,
  type ThemeAreaNodes,
} from "@platform/ui";
import { useMemo } from 'react';
import { SiteLink as Link, useSiteHref } from "@/components/SitePathProvider";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { siteExtensionRegistry } from "@/extensions/registry";
import { useSiteThemeState } from "@/themes/useSiteTheme";
import { coreSiteNavigation } from "@/core/site-navigation";
import { useLocation } from "react-router";
import {
  crossSiteLoginURL,
  siteApplicationURL,
} from "@/lib/siteApplicationURL";
import { usePublicLocalization } from "./PublicLocalization";
import { siteDesignSystemStyle } from '@/lib/siteDesignSystem';
import { configuredNavigation, configuredWidgetRegistry, postsPageNavigation } from '@/lib/sitePresentation';
import { installedContributionRegistry } from '@/extensions/installed-contributions';
import { CORE_WIDGET_DEFINITIONS } from '@platform/extensions';
import { useCustomiserPreview } from '@/lib/useCustomiserPreview';
import { customiserAssetURL } from '@/lib/customiserPresentation';
import { useCustomiserDocumentMetadata, useCustomiserPresentation } from '@/lib/useCustomiserPresentation';
import { themeResponsiveStyle } from '@/lib/siteDesignSystem';
import '@/lib/theme-layout.css';

export function useSitePresentation() {
  const storedInfo = useApiInfo();
  const storedPresentation = usePublicSitePresentation();
  const receivedPreview = useCustomiserPreview(storedInfo.data?.site_id);
  const preview = receivedPreview && storedInfo.data?.design_system && Object.keys(storedInfo.data.design_system).every((key) => Object.hasOwn(receivedPreview.design_system, key)) ? receivedPreview : null;
  const siteURL = storedInfo.data?.route_url ?? storedInfo.data?.url;
  const info = { ...storedInfo, data: storedInfo.data && preview ? { ...storedInfo.data, site_name: preview.site_name,
    site_icon_url: customiserAssetURL(siteURL!, preview.icon_asset_id), design_system: preview.design_system } : storedInfo.data };
  const livePresentation = useCustomiserPresentation(storedPresentation.data, preview, siteURL);
  const presentation = { ...storedPresentation, data: livePresentation.data, isLoading: storedPresentation.isLoading || livePresentation.loading,
    error: livePresentation.error ?? storedPresentation.error, refetch: async () => {
      const [saved] = await Promise.all([storedPresentation.refetch(), livePresentation.retry()]); return saved;
    } };
  const blockTypes = useBlockTypes({ retry: false });
  const session = useAuthSession();
  const { locale, translate: __ } = usePublicLocalization();
  const accessibleNetworks = useAccessibleNetworks({
    enabled: session.data?.authenticated === true,
  });
  const themeState = useSiteThemeState();
  const theme = themeState.theme;
  const pathname = useLocation().pathname;
  const siteHref = useSiteHref();
  const surface: ThemeSurface = session.data?.authenticated
    ? "member"
    : "public";
  const site = useMemo<ThemeSite | undefined>(() => info.data
    ? {
        iconUrl: info.data.design_system?.logo_asset_id
          ? siteApplicationURL(info.data.url, `/api/v1/assets/${info.data.design_system.logo_asset_id}/content`)
          : info.data.site_icon_url ?? undefined,
        networkName: info.data.network_name,
        siteName: info.data.site_name,
        tagline: presentation.data?.tagline,
      }
    : undefined, [info.data, presentation.data?.tagline]);
  const sites = useMemo<readonly ThemeSiteOption[]>(
    () => accessibleNetworks.data?.items.flatMap((network) =>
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
      : []),
    [accessibleNetworks.data?.items, info.data],
  );
  const postsNavigation = useMemo(() => postsPageNavigation(presentation.data), [presentation.data]);
  const extensionRegistry = useMemo(
    () => {
      const base = effectiveSiteExtensionRegistry(siteExtensionRegistry, presentation.data?.active_plugin_keys ?? []);
      try { return installedContributionRegistry(base, blockTypes.error ? [] : blockTypes.data?.items ?? [], theme.blockTheme); }
      catch { return base; }
    },
    [presentation.data?.active_plugin_keys, blockTypes.data?.items, blockTypes.error, theme.blockTheme],
  );
  const compiledNavigation = useMemo<readonly ThemeNavigationItem[]>(
    () => composeSiteNavigation(
      postsNavigation ? [...coreSiteNavigation, postsNavigation] : coreSiteNavigation,
      extensionRegistry.navigation(surface),
      surface,
    ),
    [extensionRegistry, postsNavigation, surface],
  );
  const navigation = useMemo(
    () => configuredNavigation(
      compiledNavigation,
      presentation.data?.navigation_items ?? [],
      theme.menuLocations.map((location) => location.id),
    ).map((item) => ({ ...item, label: __(item.label) })),
    [__, compiledNavigation, presentation.data?.navigation_items, theme.menuLocations],
  );
  const widgetRegistry = useMemo(
    () => configuredWidgetRegistry(extensionRegistry, presentation.data?.widgets ?? [],
      [...CORE_WIDGET_DEFINITIONS.map(({ sidebarId }) => sidebarId), ...theme.widgetAreas.map(({ id }) => id),
        ...(blockTypes.data?.items ?? []).flatMap((type) => type.presentation?.widgets.map(({ sidebar_id }) => sidebar_id) ?? [])]),
    [extensionRegistry, presentation.data?.widgets, theme.widgetAreas, blockTypes.data?.items],
  );
  const layoutAreas = useMemo<ThemeAreaNodes>(() => {
    if (!site) return Object.freeze({});
    const hasAreaHooks = widgetRegistry.regions('dynamic_sidebar_before').length > 0
      || widgetRegistry.regions('dynamic_sidebar_after').length > 0;
    return Object.freeze(Object.fromEntries(theme.widgetAreas
      .filter((area) => hasAreaHooks || widgetRegistry.widgets(area.id).length > 0)
      .map((area) => [
        area.id,
        <div key={area.id} data-widget-area={area.id}>
          <ThemeWidgetArea
            context={{ path: pathname, siteHref, site, surface }}
            registry={widgetRegistry}
            sidebarId={area.id}
          />
        </div>,
      ])));
  }, [pathname, site, siteHref, surface, theme.widgetAreas, widgetRegistry]);

  return { info, presentation, preview, session, site, sites, surface, navigation, theme, themeState, extensionRegistry, widgetRegistry, layoutAreas, locale, siteHref, __ };
}

export function SiteHeader({
  site,
  sites,
  surface,
  navigation,
  userDisplayName,
  logoutPending,
  onLogout,
  areas,
}: {
  site: ThemeSite;
  sites: readonly ThemeSiteOption[];
  surface: ThemeSurface;
  navigation: readonly ThemeNavigationItem[];
  userDisplayName?: string;
  logoutPending: boolean;
  onLogout: () => void;
  areas?: ThemeAreaNodes;
}) {
  const { theme } = useSiteThemeState();
  const activePath = useLocation().pathname;
  const { translate } = usePublicLocalization();
  const siteHref = useSiteHref();
  return (
    <theme.Header
      activePath={activePath}
      translate={translate}
      siteHref={siteHref}
      Link={Link}
      logoutPending={logoutPending}
      navigation={navigation}
      notification={userDisplayName ? <NotificationCenter /> : undefined}
      site={site}
      sites={sites}
      surface={surface}
      userDisplayName={userDisplayName}
      onLogout={onLogout}
      areas={areas}
    />
  );
}

export function SitePageChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const logout = useLogout();
  const pathname = useLocation().pathname;
  const siteHref = useSiteHref();
  const { info, presentation, preview, session, site, sites, surface, navigation, theme, themeState, extensionRegistry, layoutAreas, __ } =
    useSitePresentation();
  useCustomiserDocumentMetadata(preview, info.data?.route_url ?? info.data?.url, pathname);
  const user = session.data?.authenticated ? session.data.user : undefined;
  const context = site
    ? { path: pathname, siteHref, site, surface }
    : undefined;
  const pageSetting = presentation.data?.posts_post && pathname === siteHref(`/${presentation.data.posts_post.slug}`) ? 'posts'
    : presentation.data?.privacy_policy_post && pathname === siteHref(`/${presentation.data.privacy_policy_post.slug}`) ? 'privacy' : undefined;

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

  if (themeState.loading) return <LoadingState message={__('Loading Site…')} />;
  if (!themeState.available) return <ErrorState title={__('Site unavailable')} onRetry={themeState.retry} />;
  if (preview && presentation.isLoading) return <LoadingState message={__('Loading Site…')} />;
  if (preview && presentation.error) return <ErrorState title={__('Site unavailable')} onRetry={presentation.refetch} />;

  return (
    <div className="flex min-h-screen flex-col" data-site-responsive-layout style={{ ...siteDesignSystemStyle(info.data?.design_system), ...themeResponsiveStyle(presentation.data?.theme_layout, info.data?.theme_key, theme.assetVersion) }}>
    <theme.Root surface={surface}>
      <SiteFormThemeProvider adapter={theme.formAdapter} translate={__}>
        {context && (
          <ThemeRegion
            context={context}
            registry={extensionRegistry}
            region="platform_body_open"
          />
        )}
        {site && (
          <>
            {context && (
              <ThemeRegion
                context={context}
                registry={extensionRegistry}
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
              areas={layoutAreas}
            />
            {context && (
              <ThemeRegion
                context={context}
                registry={extensionRegistry}
                region="header.after"
              />
            )}
          </>
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={extensionRegistry}
            region="content.before"
          />
        )}
        {pageSetting ? <div className="contents" data-site-page-setting={pageSetting}>{children}</div> : children}
        {context && (
          <ThemeRegion
            context={context}
            registry={extensionRegistry}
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
            registry={extensionRegistry}
            region="footer.before"
          />
        )}
        {site && (
          <theme.Footer
            site={site}
            surface={surface}
            privacyLink={presentation.data?.privacy_policy_post ? <span data-site-page-setting="privacy"><Link href={`/${presentation.data.privacy_policy_post.slug}`}>{__('Privacy Policy')}</Link></span> : undefined}
            widgets={layoutAreas['public.footer']}
            areas={layoutAreas}
          />
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={extensionRegistry}
            region="footer.after"
          />
        )}
        {context && (
          <ThemeRegion
            context={context}
            registry={extensionRegistry}
            region="platform_footer"
          />
        )}
      </SiteFormThemeProvider>
    </theme.Root>
    </div>
  );
}
