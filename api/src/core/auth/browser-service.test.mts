import assert from 'node:assert/strict';
import test from 'node:test';
import { startBrowserFlow } from './browser-service.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const source: TenantContext = {
  network_id: '2',
  network_name: 'ATEB',
  site_id: '21',
  site_name: 'ATEB Member Area',
  site_icon_url: null,
  url: 'https://myn.atebd.com',
  scope: 'site',
  surface: 'member',
  access_mode: 'private',
  origin: 'http://my.ateb.localhost:3000',
  path_prefix: '/',
};

const target: TenantContext = {
  network_id: '3',
  network_name: 'AlumniCommons',
  site_id: '31',
  site_name: 'AlumniCommons Platform',
  site_icon_url: null,
  url: 'https://new.alumnicommons.com',
  scope: 'site',
  surface: 'website',
  access_mode: 'public',
  origin: 'http://alumnicommons.localhost:3000',
  path_prefix: '/',
};

test('keeps browser handoff on resolved aliases while preserving canonical Site URLs', async () => {
  const started = await startBrowserFlow({
    repository: {} as never,
    resolveTenant: async (origin) => {
      if (origin === source.origin) return source;
      throw new Error('Unknown Site.');
    },
    session: async () => ({ authenticated: false }),
    otpPepper: new TextEncoder().encode('development-browser-flow-test-pepper'),
  }, target, target.origin, '', {
    source_url: source.origin,
    return_path: '/admin',
  });

  const authorizationURL = new URL(started.result.authorization_url ?? '');
  assert.equal(authorizationURL.origin, source.origin);
  assert.equal(authorizationURL.searchParams.get('target_url'), target.origin);
  assert.ok(started.flowCookie);
  assert.equal(target.url, 'https://new.alumnicommons.com');
});
