import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { PluginArtifactStore } from '@platform/marketplace-client';
import {
  MarketplaceClientInputError,
  MarketplaceInstallationConflictError,
  PluginMarketplaceClientService,
} from './runtime.ts';

const environment = { MARKETPLACE_URL: 'https://marketplace.example' };

test('rejects PostgreSQL bigint overflow before contacting the Marketplace', async () => {
  const service = new PluginMarketplaceClientService(environment, unusedArtifacts(), failFetch, failTransaction);
  await assert.rejects(service.install('1', 'sample', '9223372036854775808'), MarketplaceClientInputError);
});

test('rejects an approved release that would downgrade an installed Plugin', async () => {
  const content = Buffer.from('PK\u0003\u0004');
  const checksum = createHash('sha256').update(content).digest('hex');
  const current = {
    id: '1', key: 'sample', marketplace_slug: 'sample', marketplace_release_id: '3', version: '2.0.0',
    artifact_object_key: `aa/${'a'.repeat(62)}`, artifact_sha256: 'a'.repeat(64), status: 'installed', revision: '4',
    auto_update: false, update_channel: 'stable', installed_by_user_id: '1',
  } as const;
  const fetchImplementation: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/download')) return new Response(content, { status: 200, headers: { 'content-length': String(content.length) } });
    return Response.json({
      release_id: '2', plugin_id: '1', plugin_key: 'sample', version: '1.9.0', artifact_sha256: checksum,
      manifest: { key: 'sample', name: 'Sample', summary: 'Sample Plugin', author: 'Publisher', version: '1.9.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [], serverEntry: 'server.mjs' },
    });
  };
  const artifacts: PluginArtifactStore = {
    async put() { return { object_key: `bb/${'b'.repeat(62)}`, sha256: checksum, size: content.length, created: true }; },
    async read() { throw new Error('not used'); }, async remove() {},
    async prepareInstallation() { return { release_path: 'releases/sample/1.9.0' }; },
  };
  const runTransaction = async <T,>(_context: unknown, operation: (client: { query: (sql: string) => Promise<{ rows: unknown[]; rowCount: number }> }) => Promise<T>): Promise<T> => operation({
    async query(sql) {
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (sql.includes('FROM plugin_installations')) return { rows: [current], rowCount: 1 };
      throw new Error(`Unexpected query: ${sql}`);
    },
  });
  const service = new PluginMarketplaceClientService(environment, artifacts, fetchImplementation, runTransaction as never);
  await assert.rejects(service.install('1', 'sample', '2'), MarketplaceInstallationConflictError);
});

function unusedArtifacts(): PluginArtifactStore {
  return {
    async put() { throw new Error('not used'); }, async read() { throw new Error('not used'); }, async remove() {},
    async prepareInstallation() { throw new Error('not used'); },
  };
}
const failFetch: typeof fetch = async () => { throw new Error('Marketplace must not be called.'); };
const failTransaction = async () => { throw new Error('Database must not be called.'); };
