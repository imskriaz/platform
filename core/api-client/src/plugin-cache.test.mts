import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys, useUpdateAdminPluginState } from './index.ts';

test('successful Plugin activation refreshes capability-dependent reads without live delivery or discarding drafts', async () => {
  const previousFetch = globalThis.fetch;
  try {
    for (const status of [200, 403, 409, 503]) for (const desired_state of ['enabled', 'disabled'] as const) {
      let requests = 0;
      globalThis.fetch = async () => { requests += 1; return Response.json({ selected_scope: { scope_type: 'site' } }, { status }); };
      const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false } } });
      const keys = [queryKeys.info, queryKeys.sitePresentation, queryKeys.blockTypes, queryKeys.posts,
        queryKeys.publicPostBlocks('1'), queryKeys.adminPostTypes, queryKeys.sitePostTypes,
        queryKeys.adminPostEditorOptions({ post_type: 'page' }), queryKeys.adminEnvironment,
        [...queryKeys.adminPlugins, 'applications', 'text-analysis']];
      const draftKey = ['editor', 'draft', '1'];
      let mutation: ReturnType<typeof useUpdateAdminPluginState> | undefined;
      function Probe() { mutation = useUpdateAdminPluginState(); return null; }
      try {
        for (const key of [...keys, draftKey]) client.setQueryData(key, { preserved: true });
        renderToStaticMarkup(createElement(QueryClientProvider, { client, children: createElement(Probe) }));
        assert.ok(mutation);
        const operation = mutation.mutateAsync({ pluginKey: 'text-analysis', input: { scope: { scope_type: 'site' }, desired_state, revision: 'A'.repeat(43) } });
        if (status === 200) await operation;
        else await assert.rejects(operation);
        assert.equal(requests, 1, 'Lifecycle changes never silently retry');
        for (const key of keys) assert.equal(client.getQueryState(key)?.isInvalidated, status === 200);
        assert.equal(client.getQueryState(draftKey)?.isInvalidated, false);
        assert.deepEqual(client.getQueryData(draftKey), { preserved: true });
      } finally { client.clear(); }
    }
  } finally { globalThis.fetch = previousFetch; }
});
