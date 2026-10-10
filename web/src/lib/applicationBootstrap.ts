import type { AdminEnvironment, ApiInfo } from '@platform/api-client';
import { QueryClient, hydrate, type DehydratedState } from '@tanstack/react-query';
import type { HydrationState } from 'react-router';

export interface ApplicationBootstrap {
  siteBasePath: string;
  initialSite?: ApiInfo;
  initialAdminEnvironment?: AdminEnvironment;
  initialLocale?: string;
  deniedPath?: string;
  queryState?: DehydratedState;
  routerState?: HydrationState;
}

export function createApplicationQueryClient(state?: DehydratedState): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false },
      mutations: { networkMode: 'always', retry: false },
    },
  });
  if (state) hydrate(client, state);
  return client;
}
