import assert from 'node:assert/strict';
import test from 'node:test';
import { TenantResolver } from './resolver.ts';

test('single-site mode prefers the configured primary Site and retains independent first-Site fallback', async () => {
  for (const platformURL of [undefined, 'http://platform.localhost:3000']) {
    let query = ''; let values: unknown[] = [];
    const resolver = new TenantResolver({ query: async (sql: string, parameters: unknown[]) => {
      query = sql; values = parameters;
      return { rows: [{ url: 'https://first.example.com', address_type: 'primary', canonical_url: 'https://first.example.com',
        origin: 'https://first.example.com', path_prefix: '/', network_id: '1', site_id: '42', network_name: 'Network',
        site_name: 'Site', status: 'public', theme_key: null, icon_url: null }] };
    } } as never, { MULTISITE: 'false', PLATFORM_URL: platformURL });
    const tenant = await resolver.resolve('http://platform.localhost:3000', '/');
    assert.deepEqual(values, platformURL ? [platformURL] : []);
    assert.match(query, platformURL ? /ORDER BY CASE WHEN canonical_url = \$1::TEXT THEN 0 ELSE 1 END, site_id::BIGINT/u
      : /ORDER BY site_id::BIGINT/u);
    assert.equal(tenant.site_id, '42');
    assert.equal(tenant.origin, 'http://platform.localhost:3000');
    assert.equal((await resolver.resolve('http://other.localhost:3000', '/')).site_id, '42');
  }
});
