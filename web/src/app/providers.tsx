'use client';

import * as React from 'react';
import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, type AdminEnvironment, type ApiInfo } from '@platform/api-client';
import { SitePathProvider } from '@/components/SitePathProvider';
import { PublicLocalizationProvider } from '@/components/PublicLocalization';
import { LiveUpdates } from '@/realtime/LiveUpdates';
import { AppearanceModeProvider } from '@/components/AppearanceMode';
import { UnsavedChangesProvider } from '@/components/admin-v2/useUnsavedChanges';
import { createApplicationQueryClient } from '@/lib/applicationBootstrap';
import { FormsHost } from '@/features/FormsHost';

export function Providers({
  siteBasePath,
  initialSite,
  initialAdminEnvironment,
  children,
  queryClient: suppliedClient,
  initialLocale,
}: {
  siteBasePath: string;
  initialSite?: ApiInfo;
  initialAdminEnvironment?: AdminEnvironment;
  children: React.ReactNode;
  queryClient?: QueryClient;
  initialLocale?: string;
}) {
  const [queryClient] = React.useState(
    () => {
      const client = suppliedClient ?? createApplicationQueryClient();
      if (initialSite) client.setQueryData(queryKeys.info, initialSite);
      if (initialAdminEnvironment) {
        client.setQueryData(queryKeys.adminEnvironment, initialAdminEnvironment);
      }
      return client;
    }
  );
  const [restoring, setRestoring] = React.useState(true);
  React.useEffect(() => setRestoring(false), []);

  return (
    <QueryClientProvider client={queryClient}>
      <IsRestoringProvider value={restoring}>
      <LiveUpdates sitePath={siteBasePath} />
      <SitePathProvider basePath={siteBasePath}>
        <PublicLocalizationProvider initialLocale={initialLocale}>
          <UnsavedChangesProvider><AppearanceModeProvider><FormsHost>{children}</FormsHost></AppearanceModeProvider></UnsavedChangesProvider>
        </PublicLocalizationProvider>
      </SitePathProvider>
      </IsRestoringProvider>
    </QueryClientProvider>
  );
}
