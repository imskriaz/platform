import assert from 'node:assert/strict';
import test from 'node:test';
import { createCoreHooks } from './core-hooks.ts';
import { createCompatibilityHookApi } from './compatibility.ts';

const tenant = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://site.localhost:3000',
  scope: 'site' as const,
  status: 'public' as const,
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
  ]), /not declared by this Plugin/u);
});

test('exposes the same frozen Core scope through familiar function names', async () => {
  const hooks = createCoreHooks();
  const api = createCompatibilityHookApi(hooks);
  assert.equal(api.has_filter('core.posts.public.list'), false);
  const page = await api.apply_filters(
    'core.posts.public.list',
    { items: [], page: { limit: 1, offset: 0, total: 0 } },
    tenant,
    { limit: 1, offset: 0 },
  );
  assert.deepEqual(page.items, []);
});

test('keeps compiled Plugin hook registrations isolated by owner', async () => {
  let calls = 0;
  const callback = () => { calls += 1; };
  const hooks = createCoreHooks([
    { owner: 'first-plugin', register: (scope) => {
      scope.addAction('core.posts.created', callback);
    } },
    { owner: 'second-plugin', register: (scope) => {
      scope.remove_all_actions('core.posts.created');
    } },
  ]);

  await hooks.doAction('core.posts.created', tenant, {} as never, {} as never);
  assert.equal(calls, 1);
});

test('rejects invalid compiled Plugin hook owners', () => {
  assert.throws(() => createCoreHooks([
    { owner: 'not valid', register: () => {} },
  ]), /owner must be a valid Plugin key/u);
});
