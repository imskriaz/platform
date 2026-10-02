import { type ComponentType } from 'react';
import { createBrowserRouter, matchRoutes, isRouteErrorResponse, useLocation, useRouteError, useRevalidator, type RouteObject } from 'react-router';
import { type QueryClient } from '@tanstack/react-query';
import RootLayout from './app/layout';
import AdminLayout from './app/admin/layout';
import ErrorPage from './app/error';
import NotFound from './app/not-found';
import Loading from './app/loading';
import { WebsiteNotFound } from './components/WebsiteNotFound';
import type { ApplicationBootstrap } from './lib/applicationBootstrap';
import { normalizeSiteBasePath } from './lib/sitePath';
import { pageRoutePath } from './lib/pageRoutes';
import { loadApplicationRoute, type ApiDispatcher } from './lib/routeData';
import { compiledSiteThemeKeys } from './themes/registry';

const pages = import.meta.glob<{ default: ComponentType }>('./app/**/page.tsx');

export function createApplicationRoutes(bootstrap: ApplicationBootstrap, client: QueryClient, dispatch?: ApiDispatcher): RouteObject[] {
  const children: RouteObject[] = Object.entries(pages).map(([modulePath, load]) => {
    const path = pageRoutePath(modulePath);
    return {
      id: path || 'home',
      ...(path ? { path } : { index: true }),
      loader: ({ request }) => loadApplicationRoute(request, path, bootstrap, client, dispatch, compiledSiteThemeKeys()),
      lazy: async () => {
        const { default: Page } = await load();
        return { Component: path === 'admin' || path.startsWith('admin/')
          ? () => <AdminLayout><Page /></AdminLayout>
          : Page };
      },
    };
  });
  children.push({ id: 'protected-not-found', path: '__protected-resource-not-found', loader: () => { throw new Response(null, { status: 404 }); }, element: <NotFound /> });
  return [{
    id: 'application',
    path: `${normalizeSiteBasePath(bootstrap.siteBasePath)}/`,
    element: <RootLayout bootstrap={bootstrap} queryClient={client} />,
    HydrateFallback: Loading,
    errorElement: <RootLayout bootstrap={bootstrap} queryClient={client} />,
    children: children.map((route) => ({ ...route, errorElement: <RouteFailure /> })),
  }];
}

export async function createApplicationRouter(bootstrap: ApplicationBootstrap, client: QueryClient) {
  const routes = createApplicationRoutes(bootstrap, client);
  // Load the matched page before hydration so the first browser tree equals SSR.
  await Promise.all((matchRoutes(routes, window.location) ?? []).map(async ({ route }) => {
    if (typeof route.lazy !== 'function') return;
    Object.assign(route, await route.lazy());
    delete route.lazy;
  }));
  return createBrowserRouter(routes, { hydrationData: bootstrap.routerState });
}

function RouteFailure() {
  const error = useRouteError();
  const revalidator = useRevalidator();
  const location = useLocation();
  if (isRouteErrorResponse(error) && [401, 403, 404].includes(error.status)) {
    if (location.pathname.endsWith('/__protected-resource-not-found') || /\/admin(?:\/|$)/u.test(location.pathname)) return <WebsiteNotFound />;
    return error.status === 404 ? <NotFound /> : <WebsiteNotFound />;
  }
  return <ErrorPage reset={() => { if (isRouteErrorResponse(error)) void revalidator.revalidate(); else window.location.reload(); }} />;
}
