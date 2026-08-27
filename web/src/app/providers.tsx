'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, type AdminEnvironment, type ApiInfo } from '@platform/api-client';
import { SitePathProvider } from '@/components/SitePathProvider';
import { PublicLocalizationProvider } from '@/components/PublicLocalization';
import { AppearanceModeProvider } from '@/components/AppearanceMode';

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
        <PublicLocalizationProvider>
          <AppearanceModeProvider>{children}</AppearanceModeProvider>
        </PublicLocalizationProvider>
      </SitePathProvider>
    </QueryClientProvider>
  );
}
