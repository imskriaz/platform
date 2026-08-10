'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, type ApiInfo } from '@alumnicommons/api-client';
import { SitePathProvider } from '@/components/SitePathProvider';

export function Providers({
  siteBasePath,
  initialSite,
  children,
}: {
  siteBasePath: string;
  initialSite?: ApiInfo;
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
      return client;
    }
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SitePathProvider basePath={siteBasePath}>{children}</SitePathProvider>
    </QueryClientProvider>
  );
}
