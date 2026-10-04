import assert from 'node:assert/strict';
import test from 'node:test';
import { routeMarketplaceOperation, type MarketplaceClientRuntime } from './marketplace-routes.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { MarketplaceClientIntegrityError, MarketplaceInstallBusyError, MarketplaceInstallationConflictError } from '../core/extension-installation/runtime.ts';

const origin = 'http://platform.localhost:3000';
const tenant = { network_id: '1', site_id: '2', url: origin } as TenantContext;
function runtime(failure?: Error, authenticated = true, administrator = true) {
  const calls: string[] = [];
  const service = { search: async (actor: string) => { calls.push(actor); if (failure) throw failure; return { items: [], page: { limit: 20, offset: 0, total: 0 } }; } };
  return { calls, value: { authentication: { session: async () => ({ authenticated, user: authenticated ? { id: '3', platform_admin: administrator } : undefined }) },
    pluginMarketplace: service, themeMarketplace: service, languageMarketplace: service } as unknown as MarketplaceClientRuntime };
}

test('Marketplace dependency failures expose safe responses and diagnostics without arbitrary error messages, causes or details', async () => {
  const previousOrigin = process.env.PLATFORM_URL; const originalLog = console.error; const diagnostics: unknown[][] = [];
  process.env.PLATFORM_URL = origin; console.error = (...values: unknown[]) => { diagnostics.push(values); };
  const marker = 'sensitive_fixture_value';
  const failure = Object.assign(new Error(marker, { cause: new Error(marker) }), { detail: marker });
  try {
    const state = runtime(failure);
    const response = await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), tenant, {}, state.value);
    assert.equal(response.status, 503); assert.deepEqual(state.calls, ['3']);
    assert.equal((await response.text()).includes(marker), false);
    assert.equal(diagnostics.length, 1); assert.equal(JSON.stringify(diagnostics).includes(marker), false);
    assert.ok(JSON.stringify(diagnostics).includes('marketplace_operation_failed'));
    assert.equal(diagnostics.some((entry) => entry.some((value) => value instanceof Error)), false);
  } finally {
    console.error = originalLog;
    if (previousOrigin === undefined) delete process.env.PLATFORM_URL; else process.env.PLATFORM_URL = previousOrigin;
  }
});

test('Marketplace guards authenticate and authorize before dependency work and retain safe failure classification', async () => {
  const previousOrigin = process.env.PLATFORM_URL; process.env.PLATFORM_URL = origin;
  try {
    for (const [authenticated, administrator, status] of [[false, false, 401], [true, false, 403]] as const) {
      const state = runtime(undefined, authenticated, administrator);
      const response = await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), tenant, {}, state.value);
      assert.equal(response.status, status); assert.equal(state.calls.length, 0);
    }
    const foreign = runtime();
    assert.equal((await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`),
      { ...tenant, url: 'http://other.localhost:3000' }, {}, foreign.value)).status, 404);
    assert.equal(foreign.calls.length, 0);
    for (const [error, status] of [[new MarketplaceInstallBusyError(), 503], [new MarketplaceInstallationConflictError(), 409], [new MarketplaceClientIntegrityError(), 409]] as const) {
      const state = runtime(error);
      const response = await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), tenant, {}, state.value);
      assert.equal(response.status, status);
    }
    const recovered = runtime();
    assert.equal((await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), tenant, {}, recovered.value)).status, 200);
  } finally { if (previousOrigin === undefined) delete process.env.PLATFORM_URL; else process.env.PLATFORM_URL = previousOrigin; }
});

test('Marketplace central administration uses request origin while retaining database tenant identity and role guards', async () => {
  const previousOrigin = process.env.PLATFORM_URL;
  process.env.PLATFORM_URL = origin;
  const central = { ...tenant, url: 'https://tenant.example.com', origin };
  try {
    const admin = runtime();
    assert.equal((await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), central, {}, admin.value)).status, 200);
    assert.deepEqual(admin.calls, ['3']);
    const member = runtime(undefined, true, false);
    assert.equal((await routeMarketplaceOperation('searchPluginMarketplace', new Request(`${origin}/api/v1/marketplace/plugins`), central, {}, member.value)).status, 403);
    assert.equal(member.calls.length, 0);
    const foreign = runtime();
    assert.equal((await routeMarketplaceOperation('searchPluginMarketplace', new Request('https://unknown.example.com/api/v1/marketplace/plugins'),
      { ...central, origin: 'https://unknown.example.com' }, {}, foreign.value)).status, 404);
    assert.equal(foreign.calls.length, 0);
  } finally {
    if (previousOrigin === undefined) delete process.env.PLATFORM_URL; else process.env.PLATFORM_URL = previousOrigin;
  }
});
