import { Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { useEffect } from 'react';
import type { ApiInfo } from '@platform/api-client';
import { Providers } from './providers';
import type { ApplicationBootstrap } from '@/lib/applicationBootstrap';
import type { QueryClient } from '@tanstack/react-query';

export function siteMetadata(site?: ApiInfo) {
  return {
    title: site?.site_name ?? 'Website',
    description: site ? `${site.site_name}, part of ${site.network_name}.` : 'Website temporarily unavailable.',
    icon: site?.site_icon_url ?? undefined,
    robots: site?.search_engine_visibility === false ? 'noindex, nofollow' : undefined,
  };
}

export default function RootLayout({ bootstrap, queryClient }: { bootstrap: ApplicationBootstrap; queryClient: QueryClient }) {
  const navigation = useNavigation();
  return (
    <Providers {...bootstrap} queryClient={queryClient}>
      <DocumentMetadata site={bootstrap.initialSite} />
      <div className="flex-1 w-full flex flex-col" aria-busy={navigation.state !== 'idle'}><Outlet /></div>
      <ScrollRestoration />
    </Providers>
  );
}

function DocumentMetadata({ site }: { site?: ApiInfo }) {
  const location = useLocation();
  useEffect(() => {
    const metadata = siteMetadata(site);
    document.title = metadata.title;
    // Login and callback links can contain short-lived authorization material.
    let referrer = document.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    if (!referrer) {
      referrer = document.createElement('meta');
      referrer.name = 'referrer';
      document.head.append(referrer);
    }
    referrer.content = /\/(?:login|auth\/callback)(?:\/|$)/u.test(location.pathname) ? 'no-referrer' : 'strict-origin-when-cross-origin';
  }, [location.pathname, site]);
  return null;
}
