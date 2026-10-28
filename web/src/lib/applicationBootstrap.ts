import { queryKeys, type AdminEnvironment, type ApiInfo, type AuthSession } from '@platform/api-client';
import { QueryClient, hashKey, hydrate, type DehydratedState } from '@tanstack/react-query';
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

export function applicationTenantIdentity(site: ApiInfo): string {
  return JSON.stringify([site.network_id, site.site_id, site.url, site.route_url, site.address_type, site.status]);
}

export function applicationSessionIdentity(session: AuthSession): string {
  const user = session.authenticated ? session.user : undefined;
  return JSON.stringify([session.authenticated, user?.id, user?.platform_admin, user?.network_role, user?.network_member]);
}

function applicationAdminIdentity(environment: AdminEnvironment): string {
  return JSON.stringify([environment.user.id, environment.network_id, environment.site_id,
    environment.platform_admin, environment.network_admin, environment.site_admin, environment.platform_site, environment.multisite]);
}

const retiredClients = new WeakSet<QueryClient>();

export function isApplicationQueryClientRetired(client: QueryClient): boolean {
  return retiredClients.has(client);
}

export function retireApplicationQueryClient(client: QueryClient): void {
  retiredClients.add(client);
  client.clear();
}

export function createApplicationQueryClient(state?: DehydratedState): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false },
      mutations: { networkMode: 'always', retry: false },
    },
  });
  if (state) hydrate(client, state);
  const site = client.getQueryData<ApiInfo>(queryKeys.info);
  const session = client.getQueryData<AuthSession>(queryKeys.session);
  const environment = client.getQueryData<AdminEnvironment>(queryKeys.adminEnvironment);
  const identities = new Map<string, string>([
    ...(site ? [[hashKey(queryKeys.info), applicationTenantIdentity(site)] as const] : []),
    ...(session ? [[hashKey(queryKeys.session), applicationSessionIdentity(session)] as const] : []),
    ...(environment ? [[hashKey(queryKeys.adminEnvironment), applicationAdminIdentity(environment)] as const] : []),
  ]);
  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    if (retiredClients.has(client)) { client.clear(); return; }
    const identity = event.query.queryHash === hashKey(queryKeys.info)
      ? applicationTenantIdentity(event.query.state.data as ApiInfo)
      : event.query.queryHash === hashKey(queryKeys.session)
        ? applicationSessionIdentity(event.query.state.data as AuthSession)
        : event.query.queryHash === hashKey(queryKeys.adminEnvironment)
          ? applicationAdminIdentity(event.query.state.data as AdminEnvironment) : undefined;
    if (identity === undefined) return;
    const previous = identities.get(event.query.queryHash);
    identities.set(event.query.queryHash, identity);
    if (previous !== undefined && previous !== identity) {
      // A document owns one tenant and actor; cancel old reads before rebootstrap.
      retireApplicationQueryClient(client);
      // Sign-in mutations finish their authorization handoff before replacing the document.
      const signingIn = event.query.queryHash === hashKey(queryKeys.session) && event.action.manual
        && previous === applicationSessionIdentity({ authenticated: false }) && (event.query.state.data as AuthSession).authenticated;
      if (typeof window !== 'undefined' && !signingIn) window.location.reload();
    }
  });
  return client;
}
