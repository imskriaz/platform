'use client';

import { useApiInfo, useAuthSession, useLogout } from '@alumnicommons/api-client';
import { SiteFormThemeProvider, ThemeRegion } from '@alumnicommons/ui';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { siteExtensionRegistry } from '@/extensions/registry';
import { usePathname } from 'next/navigation';

type PublicPath = '/' | '/content' | '/directory' | '/notifications';

export function PublicSiteHeader({
  activePath,
  networkName,
  siteName,
  userDisplayName,
  logoutPending,
  onLogout,
}: {
  activePath?: PublicPath;
  networkName: string;
  siteName: string;
  userDisplayName?: string;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const theme = useSiteTheme();
  return (
    <theme.Header
      activePath={activePath ?? ''}
      Link={Link}
      logoutPending={logoutPending}
      navigation={theme.navigation}
      notification={userDisplayName ? <NotificationCenter /> : undefined}
      site={{ networkName, siteName }}
      userDisplayName={userDisplayName}
      onLogout={onLogout}
    />
  );
}

export function PublicPageChrome({
  activePath,
  children,
}: {
  activePath?: Exclude<PublicPath, '/'>;
  children: React.ReactNode;
}) {
  const info = useApiInfo();
  const session = useAuthSession();
  const logout = useLogout();
  const theme = useSiteTheme();
  const pathname = usePathname() ?? '/';
  const siteHref = useSiteHref();
  const user = session.data?.authenticated ? session.data.user : undefined;

  return (
    <theme.Root>
      <SiteFormThemeProvider adapter={theme.formAdapter}>
      {info.data && (
        <ThemeRegion
          context={{
            path: pathname,
            siteHref,
            site: { networkName: info.data.network_name, siteName: info.data.site_name },
            surface: 'public',
          }}
          registry={siteExtensionRegistry}
          region="wp_body_open"
        />
      )}
      {info.data && (
        <PublicSiteHeader
          activePath={activePath}
          networkName={info.data.network_name}
          siteName={info.data.site_name}
          userDisplayName={user?.display_name}
          logoutPending={logout.isPending}
          onLogout={() => logout.mutate()}
        />
      )}
      {info.data && (
        <ThemeRegion
          context={{
            path: pathname,
            siteHref,
            site: { networkName: info.data.network_name, siteName: info.data.site_name },
            surface: 'public',
          }}
          registry={siteExtensionRegistry}
          region="content.before"
        />
      )}
      {children}
      {info.data && (
        <ThemeRegion
          context={{
            path: pathname,
            siteHref,
            site: { networkName: info.data.network_name, siteName: info.data.site_name },
            surface: 'public',
          }}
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
      {info.data && (
        <theme.Footer site={{
          networkName: info.data.network_name,
          siteName: info.data.site_name,
        }} />
      )}
      {info.data && (
        <ThemeRegion
          context={{
            path: pathname,
            siteHref,
            site: { networkName: info.data.network_name, siteName: info.data.site_name },
            surface: 'public',
          }}
          registry={siteExtensionRegistry}
          region="wp_footer"
        />
      )}
      </SiteFormThemeProvider>
    </theme.Root>
  );
}
