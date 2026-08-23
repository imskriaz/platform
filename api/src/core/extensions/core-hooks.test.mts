import assert from 'node:assert/strict';
import test from 'node:test';
import { createCoreHooks } from './core-hooks.ts';
import { createWordPressHookApi } from './wordpress.ts';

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

test('registers Core filters at boot and freezes the runtime registry', async () => {
  const hooks = createCoreHooks([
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

test('rejects a callback outside the owning namespace', () => {
  assert.throws(() => createCoreHooks([
    (registry) => registry.addFilter('posts.public.list' as 'core.posts.public.list', async () => ({
      items: [],
      page: { limit: 1, offset: 0, total: 0 },
    })),
  ]), /outside the core\./u);
});

test('rejects an undeclared Core hook even when its namespace is valid', () => {
  assert.throws(() => createCoreHooks([
    (registry) => registry.addFilter('core.unknown.event' as never, async () => undefined as never),
  ]), /not declared by this package/u);
});

test('exposes the same frozen Core scope through WordPress-shaped function names', async () => {
  const hooks = createCoreHooks();
  const api = createWordPressHookApi(hooks);
  assert.equal(api.has_filter('core.posts.public.list'), false);
  const page = await api.apply_filters(
    'core.posts.public.list',
    { items: [], page: { limit: 1, offset: 0, total: 0 } },
    tenant,
    { limit: 1, offset: 0 },
  );
  assert.deepEqual(page.items, []);
});
