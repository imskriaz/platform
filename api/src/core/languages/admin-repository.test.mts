import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminPolicyDependencyError } from '../admin-control/errors.ts';
import { PostgreSQLLanguageRepository } from './admin-repository.ts';

test('prevents disabling a dependency of the selected Site primary locale', async () => {
  let guardedLocales: unknown;
  let candidateTransition: readonly unknown[] | undefined;
  const expectedRows = [{
    networkId: '2', siteId: '3', key: 'language-base', status: 'enabled' as const, updatedAt: '2026-01-01T00:00:00.000Z',
  }];
  const client = {
    async query(sql: string, values?: unknown[]) {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      if (normalized.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
      if (normalized.includes('SELECT resource.network_id')) return { rows: [{ network_id: '2', site_id: '3', network_depth: null, key: 'language-base', status: 'enabled', updated_at: '2026-01-01T00:00:00.000Z' }] };
      if (normalized.startsWith('SELECT site.id::TEXT AS site_id')) {
        guardedLocales = values?.[0];
        return { rows: [{ site_id: '3' }] };
      }
      if (normalized.startsWith('WITH candidate AS MATERIALIZED')) {
        candidateTransition = values;
        return { rows: [{ site_id: '3' }] };
      }
      if (normalized.includes('network_ancestor_chain')) return { rows: [] };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  } as never;
  const repository = new PostgreSQLLanguageRepository([{
    key: 'language-base', name: 'Base', summary: 'Base language.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'zz', flagEmoji: '🇬🇧', pathSegment: 'zz', catalogs: [],
  }, {
    key: 'bangla', name: 'বাংলা', summary: 'Bangla.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [{ key: 'language-base', version: '1.0.0' }], locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', catalogs: [],
  }], async (_context, operation) => operation(client));
  await assert.rejects(
    () => repository.replaceStates(
      { scopeType: 'site', networkId: '2', siteId: '3' },
      [{ scope: { scopeType: 'site', networkId: '2', siteId: '3' }, key: 'language-base', desiredState: 'disabled' }],
      'revision', expectedRows, {
        tenant: { network_id: '2', site_id: '3' },
        actor: { userId: '9', platformAdmin: false, networkAdmin: false, siteAdmin: true },
        transactionContext: {},
      } as never,
    ),
    AdminPolicyDependencyError,
  );
  assert.deepEqual(guardedLocales, ['bn', 'zz']);
  assert.deepEqual(candidateTransition?.slice(0, 5), ['language-base', '2', '3', 'disabled', ['3']]);
});

test('allows inheriting a primary language when the effective parent state remains enabled', async () => {
  const expectedRows = [{
    networkId: null, siteId: null, key: 'english', status: 'enabled' as const, updatedAt: '2026-01-01T00:00:00.000Z',
  }, {
    networkId: '2', siteId: null, networkDepth: 0, key: 'english', status: 'enabled' as const, updatedAt: '2026-01-02T00:00:00.000Z',
  }, {
    networkId: '2', siteId: '3', key: 'english', status: 'enabled' as const, updatedAt: '2026-01-03T00:00:00.000Z',
  }];
  const client = {
    async query(sql: string) {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      if (normalized.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
      if (normalized.includes('SELECT resource.network_id')) return { rows: [
        { network_id: null, site_id: null, network_depth: null, key: 'english', status: 'enabled', updated_at: '2026-01-01T00:00:00.000Z' },
        { network_id: '2', site_id: null, network_depth: 0, key: 'english', status: 'enabled', updated_at: '2026-01-02T00:00:00.000Z' },
        { network_id: '2', site_id: '3', network_depth: null, key: 'english', status: 'enabled', updated_at: '2026-01-03T00:00:00.000Z' },
      ] };
      if (normalized.startsWith('SELECT site.id::TEXT AS site_id')) return { rows: [{ site_id: '3' }] };
      if (normalized.startsWith('WITH candidate AS MATERIALIZED')) return { rows: [] };
      if (normalized.startsWith('SELECT id::TEXT AS id')) return { rows: [{ id: '7', updated_at: '2026-01-03T00:00:00.000Z' }] };
      if (normalized.startsWith('DELETE FROM languages')) return { rows: [], rowCount: 1 };
      if (normalized.includes('network_ancestor_chain')) return { rows: [{ network_id: '2' }] };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  } as never;
  const repository = new PostgreSQLLanguageRepository([{
    key: 'english', name: 'English', summary: 'English.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'en', flagEmoji: '🇬🇧', pathSegment: 'en', catalogs: [],
  }], async (_context, operation) => operation(client));

  await repository.replaceStates(
    { scopeType: 'site', networkId: '2', siteId: '3' },
    [{ scope: { scopeType: 'site', networkId: '2', siteId: '3' }, key: 'english', desiredState: 'inherit' }],
    'revision', expectedRows, {
      tenant: { network_id: '2', site_id: '3' },
      actor: { userId: '9', platformAdmin: false, networkAdmin: false, siteAdmin: true },
      transactionContext: {},
    } as never,
  );
});
