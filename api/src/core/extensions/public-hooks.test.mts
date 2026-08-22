import assert from 'node:assert/strict';
import test from 'node:test';
import { createPublicHooks } from './public-hooks.ts';

const tenant = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://site.localhost:3000',
  scope: 'site' as const,
  surface: 'website' as const,
  access_mode: 'public' as const,
  origin: 'http://site.localhost:3000',
  path_prefix: '/',
};

test('registers public filters at boot and freezes the runtime registry', async () => {
  const hooks = createPublicHooks([
    (registry) => registry.addFilter('core.posts.public.list', (page) => ({
      ...page,
      items: [],
    })),
  ]);

  assert.equal(hooks.isFrozen, true);
  assert.deepEqual(await hooks.applyFilters(
    'core.posts.public.list',
    { items: [{ id: '1' }] as never[], page: { limit: 1, offset: 0, total: 1 } },
    tenant,
    { limit: 1, offset: 0 },
  ), {
    items: [],
    page: { limit: 1, offset: 0, total: 1 },
  });
});
