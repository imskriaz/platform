import { ApiError, queryKeys, type ApiInfo, type AuthSession, type SitePresentation, type PublishedPostPage, type PublicBlockTree, type ActiveLanguage, type LanguageMessageCatalog, type ThemeAssetSnapshot, type AdminEnvironment, type PluginApplicationDescriptor, type PluginApplicationPage, type PluginApplicationSettings } from '@platform/api-client';
import { QueryObserver, type FetchQueryOptions, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { redirect } from 'react-router';
import { applicationSessionIdentity, applicationTenantIdentity, isApplicationQueryClientRetired, retireApplicationQueryClient, type ApplicationBootstrap } from './applicationBootstrap.ts';
import { normalizeSiteBasePath, sitePathHref } from './sitePath.ts';
import { publicArchiveRoute } from './publicArchive.ts';
import { resolveBrowserLocale, resolvePathLocale } from './publicLocalization.ts';
import { adminAreaFromPath, canAccessAdminArea } from './adminAccess.ts';
import { applicationKeys, applicationSettingsPath } from '../extensions/application-api.ts';
import { settingsEditorLocale } from '../extensions/setting-editor.ts';
import { ApiClient } from '@platform/api-client';
import { validExtensionKey } from '@platform/extensions';
import { validateContractSchema } from '@platform/api-client/validation';
import { getCustomiserPreview } from './useCustomiserPreview';
import { projectCustomiserPresentation, publicCustomiserPage } from './customiserPresentation';

export type ApiDispatcher = (request: Request) => Promise<Response>;

/** Request-scoped API reads populate the same keys consumed by browser hooks. */
export async function loadApplicationRoute(request: Request, route: string, bootstrap: ApplicationBootstrap, client: QueryClient, dispatch?: ApiDispatcher) {
  const url = new URL(request.url);
  const base = normalizeSiteBasePath(bootstrap.siteBasePath);
  const path = url.pathname.slice(base.length) || '/';
  const assertCurrent = () => {
    request.signal.throwIfAborted();
    if (isApplicationQueryClientRetired(client)) throw new Response(null, { status: 409 });
  };
  let sessionTenantIdentity: string | undefined;
  const transport = new ApiClient({ baseUrl: url.origin, sitePath: () => url.pathname,
    transport: async (input: string | URL | Request, init?: RequestInit) => {
      const response = dispatch ? await dispatch(new Request(input, init)) : await fetch(input, init);
      if (!dispatch && new URL(input instanceof Request ? input.url : input).pathname === '/api/v1/auth/session') {
        sessionTenantIdentity = JSON.stringify([response.headers.get('X-Platform-Network-Id'), response.headers.get('X-Platform-Site-Id')]);
      }
      return response;
    },
  });
  const read = async <T,>(endpoint: string, signal: AbortSignal): Promise<T> => {
    if (isApplicationQueryClientRetired(client)) throw new Response(null, { status: 409 });
    const headers = new Headers({ 'Accept': 'application/json', 'X-Platform-Site-Path': url.pathname });
    if (dispatch) {
      for (const name of ['cookie', 'authorization', 'host', 'x-forwarded-proto']) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
    }
    const options = { headers, signal };
    return transport.request<T>(endpoint, options);
  };
  const routeQuery = async <T,>(options: FetchQueryOptions<T>, fresh = false): Promise<T> => {
    assertCurrent();
    let unsubscribe = () => {};
    let observer: QueryObserver<T> | undefined;
    let rejectCancelled: (reason: unknown) => void = () => {};
    const cancelled = new Promise<never>((_, reject) => { rejectCancelled = reject; });
    // Observer setup can fail before the cancellation race is installed.
    void cancelled.catch(() => {});
    const abort = () => {
      unsubscribe();
      const query = observer?.getCurrentQuery();
      // A paused refresh with cached data has not consumed its transport signal yet.
      if (query?.getObserversCount() === 0) void query.cancel({ revert: true });
      rejectCancelled(request.signal.reason);
    };
    request.signal.addEventListener('abort', abort, { once: true });
    try {
      // TanStack keeps a shared read alive while any navigation or mounted view consumes it.
      observer = new QueryObserver<T>(client, { ...options, enabled: false });
      unsubscribe = observer.subscribe(() => {});
      assertCurrent();
      const value = await Promise.race([fresh ? client.fetchQuery(options) : client.ensureQueryData(options), cancelled]);
      assertCurrent();
      return value;
    } finally {
      request.signal.removeEventListener('abort', abort);
      unsubscribe();
    }
  };
  const cached = <T,>(key: QueryKey, endpoint: string) => routeQuery<T>({ queryKey: key, queryFn: ({ signal }) => read<T>(endpoint, signal) });
  const cachedPublicBlocks = (postId: string) => routeQuery<PublicBlockTree>({
    queryKey: queryKeys.publicPostBlocks(postId),
    queryFn: async ({ signal }) => {
      const tree = await read<PublicBlockTree>(`/api/v1/posts/${encodeURIComponent(postId)}/blocks`, signal);
      validateContractSchema('PublicBlockTree', tree, signal);
      if (tree.post_id !== postId) throw new ApiError(0, 'invalid_response', 'The response does not match its API contract.');
      return tree;
    },
    retry: (failures, error) => failures < 1 && error instanceof ApiError && error.status === 503,
    retryDelay: 100,
  });
  const loadLocalization = async () => {
    const languages = await cached<ActiveLanguage[]>(queryKeys.activeLanguages, '/api/v1/languages');
    const locale = resolvePathLocale(languages, path) ?? (bootstrap.initialSite?.browser_locale_fallback
      ? resolveBrowserLocale(languages, dispatch
        ? acceptedLanguages(request.headers.get('accept-language'))
        : navigator.languages?.length ? navigator.languages : [navigator.language]) ?? bootstrap.initialSite.primary_locale
      : bootstrap.initialSite?.primary_locale ?? 'en');
    assertCurrent();
    bootstrap.initialLocale = locale;
    if (locale !== 'en') await cached<LanguageMessageCatalog>(queryKeys.languageCatalog(locale), `/api/v1/languages/${encodeURIComponent(locale)}/catalog`);
    return locale;
  };
  try {
    assertCurrent();
    if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) throw new Response(null, { status: 404 });
    // Any application route can be remapped to another Site while this document lives.
    if (!dispatch) {
      if (!bootstrap.initialSite) throw new Response(null, { status: 503 });
      const destination = await read<ApiInfo>('/api/v1/info', request.signal);
      assertCurrent();
      validateContractSchema('ApiInfo', destination, request.signal);
      if (applicationTenantIdentity(destination) !== applicationTenantIdentity(bootstrap.initialSite)) {
        retireApplicationQueryClient(client);
        window.location.replace(url.href);
        throw new Response(null, { status: 409 });
      }
    }
    if (bootstrap.deniedPath === url.pathname) throw new Response(null, { status: 404 });
    if (path === '/__protected-resource-not-found') throw new Response(null, { status: 404 });
    let browserSession: AuthSession | undefined;
    if (!dispatch) {
      browserSession = await read<AuthSession>('/api/v1/auth/session', request.signal);
      assertCurrent();
      const previous = client.getQueryData<AuthSession>(queryKeys.session);
      if (sessionTenantIdentity !== JSON.stringify([bootstrap.initialSite!.network_id, bootstrap.initialSite!.site_id])
        || previous && applicationSessionIdentity(previous) !== applicationSessionIdentity(browserSession)) {
        retireApplicationQueryClient(client);
        window.location.replace(url.href);
        throw new Response(null, { status: 409 });
      }
      client.setQueryData(queryKeys.session, browserSession);
    }
    if (route === 'admin' || route.startsWith('admin/')) {
      const environment = dispatch && bootstrap.initialAdminEnvironment
        ? bootstrap.initialAdminEnvironment
        : await read<AdminEnvironment>('/api/v1/admin/environment', request.signal);
      assertCurrent();
      if (!canAccessAdminArea(environment, adminAreaFromPath(path))) throw new Response(null, { status: 404 });
      client.setQueryData(queryKeys.adminEnvironment, environment);
      const [, locale] = await Promise.all([browserSession ?? cached<AuthSession>(queryKeys.session, '/api/v1/auth/session'), loadLocalization()]);
      if (adminAreaFromPath(path) === 'site') {
        try { await cached<PluginApplicationPage>(applicationKeys.list, '/api/v1/extensions'); }
        catch (error) { if (!(error instanceof ApiError) || ![401, 403].includes(error.status)) throw error; }
      }
      if (route === 'admin/extensions/:pluginKey') {
        let pluginKey: string;
        try { pluginKey = decodeURIComponent(path.slice('/admin/extensions/'.length)); }
        catch { throw new Response(null, { status: 404 }); }
        if (!validExtensionKey(pluginKey)) throw new Response(null, { status: 404 });
        const settingsSelection = url.searchParams.get('section') === 'settings' ? settingsEditorLocale(url.searchParams) : { valid: true, locale: undefined };
        const [descriptor] = await Promise.all([
          cached<PluginApplicationDescriptor>(applicationKeys.descriptor(pluginKey), `/api/v1/extensions/${encodeURIComponent(pluginKey)}/descriptor`),
          settingsSelection.valid && url.searchParams.getAll('setting').length <= 1
            ? cached<PluginApplicationSettings>(applicationKeys.settings(pluginKey, settingsSelection.locale), applicationSettingsPath(pluginKey, settingsSelection.locale))
                .catch((error: unknown) => { if (settingsSelection.locale !== undefined && error instanceof ApiError && error.status === 404) return undefined; throw error; })
            : Promise.resolve(undefined),
        ]);
        if (locale !== 'en') {
          // Missing/unavailable owner catalogs retain read-only original text and retry UI.
          await cached<LanguageMessageCatalog>(queryKeys.languageCatalog(locale, descriptor.text_domain), `/api/v1/languages/${encodeURIComponent(locale)}/catalog?text_domain=${encodeURIComponent(descriptor.text_domain)}`).catch(() => undefined);
        }
      }
      assertCurrent();
      return null;
    }
    const session = browserSession ?? await cached<AuthSession>(queryKeys.session, '/api/v1/auth/session');
    if (bootstrap.initialSite?.status === 'private' && !session.authenticated && route !== 'login') {
      throw redirect(sitePathHref(bootstrap.siteBasePath, `/login?next=${encodeURIComponent(path + url.search)}`));
    }
    // Login must remain available even when private content/languages are denied.
    if (route === 'login') { assertCurrent(); return null; }
    const [storedPresentation, locale] = await Promise.all([
      cached<SitePresentation>(queryKeys.sitePresentation, '/api/v1/presentation'),
      loadLocalization(),
      cached<ThemeAssetSnapshot>(queryKeys.activeThemeAssets, '/api/v1/theme-assets').catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404) throw new ApiError(503, 'theme_unavailable', 'The active Theme is unavailable.');
          throw error;
      }),
    ]);
    if (route !== '' && route !== '*') { assertCurrent(); return null; }
    let presentation = storedPresentation;
    const preview = !dispatch ? getCustomiserPreview(bootstrap.initialSite?.site_id) : null;
    if (preview && bootstrap.initialSite) {
      const selected = await Promise.all([preview.page_settings.homepage_post_id, preview.page_settings.posts_post_id, preview.page_settings.privacy_policy_post_id].map(async (id) => {
        if (!id) return null;
        const query = `limit=1&offset=0&post_id=${encodeURIComponent(id)}`;
        const result = await routeQuery<PublishedPostPage>({ queryKey: [...queryKeys.posts, query], staleTime: 0,
          queryFn: ({ signal }) => read(`/api/v1/posts?${query}`, signal) }, true);
        return publicCustomiserPage(result, id, preview.site_id);
      }));
      assertCurrent();
      if (getCustomiserPreview(preview.site_id) !== preview) throw new Response(null, { status: 503 });
      presentation = projectCustomiserPresentation(storedPresentation, preview, bootstrap.initialSite.route_url ?? bootstrap.initialSite.url,
        [selected[0]!, selected[1]!, selected[2]!]);
    }
    const selectedPath = path.replace(/^\/+|\/+$/gu, '');
    const postsPage = presentation.posts_post;
    const privacyPage = presentation.privacy_policy_post;
    const archive = publicArchiveRoute(selectedPath, presentation.archive_bases);
    const showsPosts = Boolean(postsPage && selectedPath === postsPage.slug);
    const requestedPostId = url.searchParams.get('p');
    if (requestedPostId !== null && (url.searchParams.getAll('p').length !== 1 || !/^[1-9][0-9]{0,18}$/u.test(requestedPostId) || BigInt(requestedPostId) > 9223372036854775807n)) throw new Response(null, { status: 404 });
    const postLimit = requestedPostId ? 1 : route === '' || showsPosts || archive ? presentation.posts_per_page : 100;
    const parameters = new URLSearchParams({ limit: String(postLimit), offset: '0', locale });
    if (requestedPostId) parameters.set('post_id', requestedPostId);
    for (const name of ['search', 'category', 'tag', 'author'] as const) {
      const value = requestedPostId ? undefined : archive?.query[name];
      if (value) parameters.set(name, value);
    }
    const query = parameters.toString();
    const posts = await cached<PublishedPostPage>([...queryKeys.posts, query], `/api/v1/posts?${query}`);
    const selectedPost = requestedPostId
      ? posts.items.find((post) => post.id === requestedPostId && selectedPath === new URL(post.permalink_path, url.origin).pathname.replace(/^\/+|\/+$/gu, ''))
      : route === '' ? presentation.homepage_mode === 'page' ? presentation.homepage_post : undefined
      : privacyPage?.slug === selectedPath ? privacyPage
        : posts.items.find((post) => selectedPath === post.permalink_path.replace(/^\/+|\/+$/gu, '') || selectedPath === post.slug.replace(/^\/+|\/+$/gu, ''));
    if (requestedPostId && !selectedPost || route === '*' && (!selectedPost && !showsPosts && !archive || archive && posts.archive_context?.template !== archive.template)) {
      throw new Response(null, { status: 404 });
    }
    if (selectedPost) await Promise.all([cachedPublicBlocks(selectedPost.id), cached(queryKeys.blockTypes, '/api/v1/blocks/types')]);
    assertCurrent();
    return null;
  } catch (error) {
    if (request.signal.aborted) throw request.signal.reason;
    if (error instanceof Response) throw error;
    if (isApplicationQueryClientRetired(client)) throw new Response(null, { status: 409 });
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) throw new Response(null, { status: 404 });
    throw new Response(null, { status: 503 });
  }
}

export function acceptedLanguages(value: string | null): string[] {
  return (value ?? '').split(',').slice(0, 16).map((part, position) => {
    const [locale, ...parameters] = part.trim().split(';');
    const quality = parameters.find((parameter) => parameter.trim().startsWith('q='));
    const weight = quality === undefined ? 1 : Number(quality.trim().slice(2));
    return { locale: locale ?? '', weight: Number.isFinite(weight) && weight >= 0 && weight <= 1 ? weight : 0, position };
  }).filter((entry) => entry.weight > 0 && /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/iu.test(entry.locale))
    .sort((left, right) => right.weight - left.weight || left.position - right.position).map((entry) => entry.locale);
}
