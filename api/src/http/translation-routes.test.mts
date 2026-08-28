import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession } from '@platform/api-client';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { routeAdminOperation } from './admin-routes.ts';

const tenant: TenantContext = {
  network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://network.localhost:3000', scope: 'site', status: 'public',
  origin: 'http://network.localhost:3000', path_prefix: '/',
};
const session: AuthSession = {
  authenticated: true,
  expires_at: '2026-08-24T12:00:00.000Z',
  user: { id: '11', email: 'admin@example.test', display_name: 'Admin', platform_admin: false, network_role: 'network_admin', network_member: true },
};

function runtimeWith(translations: Record<string, (...args: any[]) => Promise<any>>) {
  return {
    authentication: { session: async () => session },
    authorization: { allowed: async () => true },
    translations,
  } as never;
}

test('reads a locale override through the generic object identity route', async () => {
  let received: unknown[] = [];
  const response = await routeAdminOperation(
    'getAdminTranslation',
    new Request('http://network.localhost:3000/api/v1/admin/translations/site.setting/title?locale=bn'),
    tenant,
    { objectType: 'site.setting', objectId: 'title' },
    runtimeWith({ get: async (...args) => { received = args; return { object_type: 'site.setting', object_id: 'title', locale: 'bn', fields: { title: 'হ্যালো' }, revision: '2', state: 'override' }; } }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(received.slice(1, 4), ['site.setting', 'title', 'bn']);
  assert.equal((await response.json()).state, 'override');
});

test('saves an override and resets it with its numeric revision', async () => {
  let saved: unknown[] = [];
  let reset: unknown[] = [];
  const runtime = runtimeWith({
    save: async (...args) => { saved = args; return { object_type: 'post', object_id: '42', locale: 'bn', fields: { title: 'শিরোনাম' }, revision: '3', state: 'override' }; },
    reset: async (...args) => { reset = args; },
  });
  const put = await routeAdminOperation(
    'putAdminTranslation',
    new Request('http://network.localhost:3000/api/v1/admin/translations/post/42', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: 'bn', fields: { title: 'শিরোনাম' }, revision: '2' }),
    }),
    tenant, { objectType: 'post', objectId: '42' }, runtime,
  );
  assert.equal(put.status, 200);
  assert.deepEqual(saved.slice(1), ['post', '42', 'bn', { title: 'শিরোনাম' }, '2']);
  const remove = await routeAdminOperation(
    'deleteAdminTranslation',
    new Request('http://network.localhost:3000/api/v1/admin/translations/post/42?locale=bn&revision=3', { method: 'DELETE' }),
    tenant, { objectType: 'post', objectId: '42' }, runtime,
  );
  assert.equal(remove.status, 204);
  assert.deepEqual(reset.slice(1), ['post', '42', 'bn', '3']);
});

test('rejects missing locale before touching the translation service', async () => {
  const response = await routeAdminOperation(
    'getAdminTranslation',
    new Request('http://network.localhost:3000/api/v1/admin/translations/post/42'),
    tenant,
    { objectType: 'post', objectId: '42' },
    runtimeWith({ get: async () => { throw new Error('database called'); } }),
  );
  assert.equal(response.status, 400);
});
