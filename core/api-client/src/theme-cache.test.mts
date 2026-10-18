import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, useUpdateAdminThemeState, useInstallThemeMarketplaceRelease } from './index.ts';

test('Theme activation and release installation invalidate public presentation and template snapshots', async () => {
  const previousFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests += 1; return Response.json({ selected_scope: { scope_type: 'site' } }); };
  try {
    for (const installation of [false, true]) {
      const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false } } });
      let activate: ReturnType<typeof useUpdateAdminThemeState> | undefined;
      let install: ReturnType<typeof useInstallThemeMarketplaceRelease> | undefined;
      function Probe() { activate = useUpdateAdminThemeState(); install = useInstallThemeMarketplaceRelease(); return null; }
      try {
        for (const key of [queryKeys.info, queryKeys.activeThemeAssets, queryKeys.sitePresentation]) client.setQueryData(key, { cached: true });
        renderToStaticMarkup(createElement(QueryClientProvider, { client, children: createElement(Probe) }));
        assert.ok(activate && install);
        if (installation) await install.mutateAsync({ slug: 'example', releaseId: '1' });
        else await activate.mutateAsync({ themeKey: 'community', input: { scope: { scope_type: 'site' }, desired_state: 'enabled', revision: 'A'.repeat(43) } });
        for (const key of [queryKeys.info, queryKeys.activeThemeAssets, queryKeys.sitePresentation]) assert.equal(client.getQueryState(key)?.isInvalidated, true);
      } finally { client.clear(); }
    }
    assert.equal(requests, 2);
  } finally { globalThis.fetch = previousFetch; }
});
