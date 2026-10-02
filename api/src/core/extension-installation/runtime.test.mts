import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { PluginArtifactStore } from '@platform/marketplace-client';
import {
  MarketplaceClientInputError,
  MarketplaceClientIntegrityError,
  MarketplaceInstallationConflictError,
  PluginMarketplaceClientService,
} from './runtime.ts';

const environment = { MARKETPLACE_URL: 'https://marketplace.example' };
const trustedRelease = { verify: () => true } as const;

test('rejects PostgreSQL bigint overflow before contacting the Marketplace', async () => {
  const service = new PluginMarketplaceClientService(environment, unusedArtifacts(), failFetch, failTransaction, trustedRelease);
  await assert.rejects(service.install('1', 'sample', '9223372036854775808'), MarketplaceClientInputError);
});

test('rejects an untrusted release attestation before downloading or reading installation state', async () => {
  let requests = 0;
  const manifest = { key: 'sample', name: 'Sample', summary: 'Sample Plugin', author: 'Publisher', version: '2.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [], serverEntry: 'server.mjs' } as const;
  const fetchImplementation: typeof fetch = async () => {
    requests += 1;
    return Response.json({
      release_id: '4', plugin_id: '1', plugin_key: 'sample', version: '2.0.0', artifact_sha256: 'a'.repeat(64),
      artifact_size: 123, attestation_key_id: 'unknown', attestation_signature: 'a'.repeat(86), manifest,
    });
  };
  const service = new PluginMarketplaceClientService(
    environment,
    unusedArtifacts(),
    fetchImplementation,
    failTransaction,
    { verify: () => false },
  );

  await assert.rejects(service.install('1', 'sample', '4'), MarketplaceClientIntegrityError);
  assert.equal(requests, 1);
});

test('rejects an approved release that would downgrade an installed Plugin', async () => {
  const content = Buffer.from('PK\u0003\u0004');
  const checksum = createHash('sha256').update(content).digest('hex');
  const current = {
    id: '1', key: 'sample', marketplace_slug: 'sample', marketplace_release_id: '3', version: '2.0.0',
    artifact_object_key: `aa/${'a'.repeat(62)}`, artifact_sha256: 'a'.repeat(64), status: 'installed', revision: '4',
    active_version: '2.0.0',
    auto_update: false, update_channel: 'stable', installed_by_user_id: '1',
  } as const;
  const fetchImplementation: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/download')) return new Response(content, { status: 200, headers: { 'content-length': String(content.length) } });
    return Response.json({
      release_id: '2', plugin_id: '1', plugin_key: 'sample', version: '1.9.0', artifact_sha256: checksum, artifact_size: content.length, attestation_key_id: 'test', attestation_signature: 'a'.repeat(86),
      manifest: { key: 'sample', name: 'Sample', summary: 'Sample Plugin', author: 'Publisher', version: '1.9.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [], serverEntry: 'server.mjs' },
    });
  };
  const artifacts: PluginArtifactStore = {
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: true }; },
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
  const service = new PluginMarketplaceClientService(environment, artifacts, fetchImplementation, runTransaction as never, trustedRelease);
  await assert.rejects(service.install('1', 'sample', '2'), MarketplaceInstallationConflictError);
});

test('stages an upgrade as a separate release without overwriting the active release', async () => {
  let pinned = false;
  let pinSettled = false;
  const content = Buffer.from('PK\u0003\u0004');
  const checksum = createHash('sha256').update(content).digest('hex');
  const current = {
    id: '1', key: 'sample', marketplace_slug: 'sample', marketplace_release_id: '3', version: '1.0.0',
    artifact_object_key: `aa/${'a'.repeat(62)}`, artifact_sha256: 'a'.repeat(64), status: 'installed', revision: '4',
    active_version: '1.0.0', auto_update: false, update_channel: 'stable', installed_by_user_id: '1',
  } as const;
  const fetchImplementation: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/download')) return new Response(content, { status: 200, headers: { 'content-length': String(content.length) } });
    return Response.json({
      release_id: '4', plugin_id: '1', plugin_key: 'sample', version: '2.0.0', artifact_sha256: checksum, artifact_size: content.length, attestation_key_id: 'test', attestation_signature: 'a'.repeat(86),
      manifest: { key: 'sample', name: 'Sample', summary: 'Sample Plugin', author: 'Publisher', version: '2.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [], serverEntry: 'server.mjs' },
    });
  };
  const artifacts: PluginArtifactStore = {
    async withPin<T>(operation: () => Promise<T>): Promise<T> {
      assert.equal(pinned, false);
      pinned = true;
      try { return await operation(); }
      finally { pinned = false; pinSettled = true; }
    },
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: true }; },
    async read() { throw new Error('not used'); }, async remove() {},
    async prepareInstallation() { return { release_path: 'releases/sample/2.0.0' }; },
  };
  const statements: string[] = [];
  const runTransaction = async <T,>(_context: unknown, operation: (client: { query: (sql: string) => Promise<{ rows: unknown[]; rowCount: number }> }) => Promise<T>): Promise<T> => operation({
    async query(sql) {
      assert.equal(pinned, true, 'physical ownership remains pinned through the staging transaction');
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      statements.push(normalized);
      if (normalized.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (normalized.includes('FROM plugin_installations')) return { rows: [current], rowCount: 1 };
      if (normalized.startsWith('UPDATE plugin_installations SET marketplace_slug')) return { rows: [], rowCount: 1 };
      if (normalized.startsWith('UPDATE plugin_installations SET removal_requested_at')) return { rows: [], rowCount: 1 };
      if (normalized.startsWith("UPDATE plugin_installation_releases SET state = 'retired'")) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('INSERT INTO plugin_installation_releases')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  });

  const result = await new PluginMarketplaceClientService(environment, artifacts, fetchImplementation, runTransaction as never, trustedRelease)
    .install('1', 'sample', '4');

  assert.deepEqual(result, { plugin_key: 'sample', version: '2.0.0', status: 'staged', activation_pending: true });
  assert.equal(pinSettled, true);
  assert.equal(pinned, false);
  assert.equal(statements.some((sql) => /UPDATE plugin_installations SET[^;]*marketplace_release_id/u.test(sql)), false);
  assert.equal(statements.some((sql) => sql.startsWith('INSERT INTO plugin_installation_releases')), true);
  assert.equal(statements.some((sql) => sql.includes("WHERE plugin_key = $1 AND state = 'staged'")), true);
  assert.equal(statements.some((sql) => sql.includes("state = 'active'") && sql.startsWith('UPDATE plugin_installation_releases')), false);
});

test('resolves and stages exact dependencies before the requested Plugin release', async () => {
  const content = Buffer.from('PK\u0003\u0004');
  const checksum = createHash('sha256').update(content).digest('hex');
  const requests: string[] = [];
  const release = (key: string, version: string, releaseId: string, dependencies: readonly { key: string; version: string }[] = [], slug?: string) => ({
    release_id: releaseId, plugin_id: releaseId, plugin_key: key, version, artifact_sha256: checksum,
    artifact_size: content.length, attestation_key_id: 'test', attestation_signature: 'a'.repeat(86),
    ...(slug ? { marketplace_slug: slug } : {}),
    manifest: { key, name: key, summary: `${key} Plugin`, author: 'Publisher', version, hostApi: 1, allowedScopes: ['platform'], dependencies, serverEntry: 'server.mjs' },
  });
  const fetchImplementation: typeof fetch = async (input) => {
    const url = String(input); requests.push(url);
    if (url.includes('/download')) return new Response(content, { status: 200, headers: { 'content-length': String(content.length) } });
    if (url.includes('/by-key/dependency/versions/1.0.0')) return Response.json(release('dependency', '1.0.0', '2', [], 'dependency-slug'));
    return Response.json(release('sample', '2.0.0', '4', [{ key: 'dependency', version: '1.0.0' }]));
  };
  const staged: string[] = [];
  const runTransaction = async <T,>(_context: unknown, operation: (client: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[]; rowCount: number }> }) => Promise<T>): Promise<T> => operation({
    async query(sql, values = []) {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      if (normalized.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
      if (normalized.includes('FROM plugin_installations')) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('INSERT INTO plugin_installations')) return { rows: [], rowCount: 1 };
      if (normalized.startsWith('UPDATE plugin_installations SET removal_requested_at')) return { rows: [], rowCount: 1 };
      if (normalized.startsWith("UPDATE plugin_installation_releases SET state = 'retired'")) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('INSERT INTO plugin_installation_releases')) { staged.push(String(values[0])); return { rows: [], rowCount: 1 }; }
      throw new Error(`Unexpected query: ${normalized}`);
    },
  });
  const artifacts: PluginArtifactStore = {
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: true }; },
    async read() { throw new Error('not used'); }, async remove() {}, async prepareInstallation(candidate) { return { release_path: `releases/${candidate.plugin_key}/${candidate.version}` }; },
  };
  await new PluginMarketplaceClientService(environment, artifacts, fetchImplementation, runTransaction as never, trustedRelease).install('1', 'sample', '4');
  assert.deepEqual(staged, ['dependency', 'sample']);
  assert.ok(requests.findIndex((url) => url.includes('/dependency-slug/releases/2/download')) < requests.findIndex((url) => url.includes('/sample/releases/4/download')));
});

function unusedArtifacts(): PluginArtifactStore {
  return {
    async put() { throw new Error('not used'); }, async read() { throw new Error('not used'); }, async remove() {},
    async prepareInstallation() { throw new Error('not used'); },
  };
}
const failFetch: typeof fetch = async () => { throw new Error('Marketplace must not be called.'); };
const failTransaction = async () => { throw new Error('Database must not be called.'); };
