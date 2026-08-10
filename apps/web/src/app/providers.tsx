'use client';

import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, type ApiInfo } from '@alumnicommons/api-client';
import { SitePathProvider } from '@/components/SitePathProvider';

export function Providers({ siteBasePath, initialTenant, children }: { siteBasePath: string; initialTenant?: ApiInfo; children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () => {
      const client = new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute default stale time
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      });
      if (initialTenant) client.setQueryData(queryKeys.info, initialTenant);
      return client;
    }
  );

  return <QueryClientProvider client={queryClient}><SitePathProvider basePath={siteBasePath}>{children}</SitePathProvider></QueryClientProvider>;
}
