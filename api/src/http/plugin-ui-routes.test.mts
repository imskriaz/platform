import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { PluginApplicationConflictError, PluginApplicationForbiddenError, PluginApplicationUnavailableError } from '../core/plugins/application-settings.ts';
import { PluginUiAssetUnavailableError } from '../core/plugins/application-ui-assets.ts';
import { routePluginUiAsset } from './plugin-ui-routes.ts';

const tenant = { network_id: '1', site_id: '2', url: 'http://platform.localhost:3000' } as TenantContext;
const generation = 'a'.repeat(64);
const url = `http://platform.localhost:3000/api/v1/extensions/text-analysis/ui/${generation}/ui.mjs`;
function services(authenticated = true, error?: Error): Parameters<typeof routePluginUiAsset>[3] {
  return {
    authentication: { session: async () => ({ authenticated, user: authenticated ? { id: '3', platform_admin: false, network_role: 'member' } : undefined }) } as unknown as Parameters<typeof routePluginUiAsset>[3]['authentication'],
    uiAssets: { get: async (context, key, requestedGeneration) => {
      assert.equal(context.actor.userId, '3'); assert.equal(context.actor.siteAdmin, false);
      assert.ok(context.transactionContext);
      assert.equal(context.transactionContext.siteId, '2');
      assert.equal(key, 'text-analysis'); assert.equal(requestedGeneration, generation);
      if (error) throw error;
      return new Response('export const sdkVersion=1;', { headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
    } },
  };
}

test('UI endpoint authenticates before query validation and preserves verified module headers', async () => {
  const parameters = { pluginKey: 'text-analysis', generation };
  const anonymous = await routePluginUiAsset(new Request(`${url}?unknown=1`), tenant, parameters, services(false));
  assert.equal(anonymous.status, 401);
  assert.equal((await routePluginUiAsset(new Request(`${url}?unknown=1`), tenant, parameters, services())).status, 400);
  const response = await routePluginUiAsset(new Request(url), tenant, parameters, services());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/javascript');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('UI endpoint distinguishes authorization, retirement, stale generation and unavailable storage', async () => {
  for (const [error, status] of [
    [new PluginApplicationForbiddenError('protected'), 403],
    [new PluginApplicationUnavailableError('protected'), 404],
    [new PluginApplicationConflictError('protected'), 409],
    [new PluginUiAssetUnavailableError('protected'), 503],
  ] as const) {
    const response = await routePluginUiAsset(new Request(url), tenant, { pluginKey: 'text-analysis', generation }, services(true, error));
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.ok(!(await response.text()).includes('protected'));
    if (status === 503) assert.equal(response.headers.get('retry-after'), '1');
  }
});
