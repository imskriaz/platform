import assert from 'node:assert/strict';
import test from 'node:test';
import { ensurePrimaryLocaleActiveForNewSite } from './primary-locale.ts';

test('new Site creation activates the selected Language at Site scope without widening its parents', async () => {
  const statements: Array<Readonly<{ sql: string; values: readonly unknown[] }>> = [];
  const client = {
    async query(sql: string, values: readonly unknown[] = []) {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      statements.push({ sql: normalized, values });
      if (normalized.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (normalized.includes('SELECT network_id::TEXT FROM network_ancestor_chain')) {
        return { rows: [{ network_id: '7' }], rowCount: 1 };
      }
      if (normalized.includes('SELECT resource.network_id')) {
        return { rows: [{
          network_id: null, site_id: null, network_depth: null, key: 'english', status: 'enabled', updated_at: '2026-01-01T00:00:00.000Z',
        }], rowCount: 1 };
      }
      if (normalized.startsWith('SELECT id::TEXT AS id')) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('INSERT INTO languages')) return { rows: [], rowCount: 1 };
      if (normalized.includes('FROM languages AS language')) return { rows: [
        { network_id: null, site_id: null, network_depth: null, language_key: 'english', status: 'enabled' },
        { network_id: '7', site_id: '9', network_depth: null, language_key: 'english', status: 'enabled' },
      ], rowCount: 2 };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  } as never;
  const active = await ensurePrimaryLocaleActiveForNewSite(
    client,
    { network_id: '7', site_id: '9' },
    'en',
    [{
      key: 'english', name: 'English', summary: 'English.', author: 'Test', version: '1.0.0', hostApi: 1,
      allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'en', flagEmoji: '🇬🇧', pathSegment: 'en', catalogs: [],
    }],
  );

  assert.equal(active, true);
  const insert = statements.find(({ sql }) => sql.startsWith('INSERT INTO languages'));
  assert.deepEqual(insert?.values, ['7', '9', 'english', 'enabled']);
  assert.equal(statements.some(({ sql }) => sql.startsWith('UPDATE languages')), false);
});
