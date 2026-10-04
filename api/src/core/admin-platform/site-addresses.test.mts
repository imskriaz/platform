import assert from 'node:assert/strict';
import test from 'node:test';
import { NetworkManagementInputError, NetworkManagementService } from './network-management.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant = { network_id: '1', site_id: '2', origin: 'http://localhost:3000', path_prefix: '/' } as TenantContext;
const configuration = { name: 'Site', url: 'https://example.com', url_aliases: ['http://localhost:3000'], url_redirects: ['https://old.example.com'], tagline: '', administration_email: '', phone: '', status: 'public' as const, locale: 'en', timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null };
const actor = { userId: '3', platformAdmin: true };

function fixture(platformURL?: string) {
  const statements: { sql: string; values?: readonly unknown[] }[] = [];
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string, values?: readonly unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('FROM sites') && sql.includes('FOR UPDATE')) return { rowCount: 1, rows: [{ network_id: '1', is_primary: false, url: 'https://example.com' }] };
      if (sql.includes('SELECT EXISTS')) return { rows: [{ exists: true }] };
      return { rowCount: 1, rows: [] };
    },
  } as never), platformURL);
  return { service, statements };
}

test('writes aliases and redirects with distinct persisted types in the scoped transaction', async () => {
  const { service, statements } = fixture();
  await service.updatePlatformSite(tenant, actor, '2', configuration);
  const writes = statements.filter(({ sql }) => sql.includes('INSERT INTO site_meta'));
  assert.deepEqual(writes.map(({ values }) => values?.slice(3)), [['http://localhost:3000', 'alias'], ['https://old.example.com', 'redirect']]);
  assert.ok(statements.findIndex(({ sql }) => sql.includes('DELETE FROM site_meta')) < statements.findIndex(({ sql }) => sql.includes('UPDATE sites')));
});

test('denies deleting or redirecting the address currently in use before any write', async () => {
  for (const next of [
    { ...configuration, url_aliases: [] },
    { ...configuration, url_aliases: [], url_redirects: ['http://localhost:3000'] },
  ]) {
    const { service, statements } = fixture();
    await assert.rejects(service.updatePlatformSite(tenant, actor, '2', next), NetworkManagementInputError);
    assert.ok(!statements.some(({ sql }) => /UPDATE sites|DELETE FROM site_meta/.test(sql)));
  }
});

test('can promote the in-use alias to primary without removing its availability', async () => {
  const { service, statements } = fixture();
  await service.updatePlatformSite(tenant, actor, '2', { ...configuration, url: 'http://localhost:3000', url_aliases: ['https://example.com'] });
  assert.equal(statements.find(({ sql }) => sql.includes('UPDATE sites'))?.values?.[2], 'http://localhost:3000');
});

test('rejects missing, malformed, duplicate and over-capacity address inputs before transaction admission', async () => {
  for (const next of [
    { ...configuration, url_redirects: undefined },
    { ...configuration, url_redirects: [42] },
    { ...configuration, url_redirects: ['localhost:3000'] },
    { ...configuration, url_redirects: ['https://example.com/'] },
    { ...configuration, url_redirects: Array.from({ length: 20 }, (_, i) => `https://old${i}.example.com`) },
  ]) {
    const { service, statements } = fixture();
    await assert.rejects(service.updatePlatformSite(tenant, actor, '2', next as never), NetworkManagementInputError);
    assert.equal(statements.length, 0);
  }
});


test('protects the current deployment URL after routing configuration changes', async (context) => {
  const previous = process.env.PLATFORM_URL;
  context.after(() => {
    if (previous === undefined) delete process.env.PLATFORM_URL;
    else process.env.PLATFORM_URL = previous;
  });
  process.env.PLATFORM_URL = 'https://previous.example.com';
  const { service, statements } = fixture();
  process.env.PLATFORM_URL = configuration.url;
  await assert.rejects(service.updatePlatformSite(tenant, actor, '2', {
    ...configuration, url: 'https://changed.example.com',
  }), NetworkManagementInputError);
  assert.ok(!statements.some(({ sql }) => /UPDATE sites|DELETE FROM site_meta/.test(sql)));
});
