import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { MarketplaceArtifactStore, MarketplaceInstallCandidate } from '@alumnicommons/marketplace-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import {
  MarketplaceClientIntegrityError,
  MarketplaceInstallBusyError,
  MarketplaceClientService,
  MarketplaceClientUnavailableError,
  MarketplaceInstallationConflictError,
} from './runtime.ts';

test('requires a public Marketplace URL without an exposed listener port', () => {
  assert.throws(
    () => new MarketplaceClientService({ MARKETPLACE_URL: 'https://market.alumnicommons.com:3010' }),
    /without a public port/u,
  );
});

test('searches only the configured public Marketplace origin', async () => {
  const requests: string[] = [];
  const redirects: Array<RequestRedirect | undefined> = [];
  const fetchImplementation = (async (input: URL | RequestInfo, init?: RequestInit) => {
    requests.push(String(input));
    redirects.push(init?.redirect);
    return Response.json({ items: [], page: { limit: 20, offset: 0, total: 0 } });
  }) as typeof fetch;
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    unusedArtifacts(),
    fetchImplementation,
  );

  await service.search({ type: 'module', search: 'directory', limit: 20, offset: 0 });

  assert.deepEqual(requests, [
    'https://market.alumnicommons.com/api/v1/marketplace?type=module&search=directory&limit=20&offset=0',
  ]);
  assert.deepEqual(redirects, ['error']);
});

test('bounds Marketplace JSON responses when the server omits Content-Length', async () => {
  const halfMegabyte = new Uint8Array(512 * 1024);
  let pulls = 0;
  let cancelled = false;
  const fetchImplementation = (async () => new Response(new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(halfMegabyte);
    },
    cancel() { cancelled = true; },
  }))) as typeof fetch;
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    unusedArtifacts(),
    fetchImplementation,
  );

  await assert.rejects(service.search({ limit: 20, offset: 0 }), MarketplaceClientUnavailableError);
  assert.ok(pulls >= 3 && pulls <= 4, `expected a bounded stream read, received ${pulls} chunks`);
  assert.equal(cancelled, true);
});

test('verifies and stages one exact approved release locally', async () => {
  const content = Buffer.from('PK\u0003\u0004verified-package');
  const checksum = createHash('sha256').update(content).digest('hex');
  const queries: unknown[][] = [];
  let prepared: MarketplaceInstallCandidate | undefined;
  const artifacts: MarketplaceArtifactStore = {
    async put(value) {
      assert.deepEqual(value, content);
      return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: value.length, created: true };
    },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('cleanup must not run'); },
    async prepareInstallation(candidate) {
      prepared = candidate;
      return { release_path: 'D:/packages/community-directory' };
    },
  };
  const fetchImplementation = (async (input: URL | RequestInfo) => {
    const url = String(input);
    if (url.endsWith('/download')) {
      return new Response(Uint8Array.from(content), { headers: { 'Content-Length': String(content.length) } });
    }
    return Response.json({
      release_id: '42',
      package_id: '7',
      package_key: 'community-directory',
      package_type: 'module',
      version: '1.2.3',
      artifact_sha256: checksum,
      manifest: {
        key: 'community-directory',
        type: 'module',
        name: 'Community Directory',
        summary: 'A directory module.',
        version: '1.2.3',
        hostApi: 1,
        allowedScopes: ['network'],
        dependencies: [],
        serverEntry: 'server.mjs',
      },
    });
  }) as typeof fetch;
  const runTransaction = async <T,>(
    context: TransactionContext,
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> => {
    assert.deepEqual(context, { userId: '9', platformAdmin: true });
    const client = {
      query: async (sql: string, values?: readonly unknown[]) => {
        if (sql.includes('FROM package_installations AS installation')) return { rows: [], rowCount: 0 };
        if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
        queries.push([...(values ?? [])]);
        return { rows: [], rowCount: 1 };
      },
    } as unknown as PoolClient;
    return operation(client);
  };
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    artifacts,
    fetchImplementation,
    runTransaction,
  );

  const result = await service.install('9', 'community-directory', '42');

  assert.equal(prepared?.artifact_sha256, checksum);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0]?.slice(0, 6), [
    'community-directory', 'module', '42', '1.2.3', `${checksum.slice(0, 2)}/${checksum.slice(2)}`, checksum,
  ]);
  assert.deepEqual(result, {
    package_key: 'community-directory',
    version: '1.2.3',
    status: 'staged',
    restart_required: true,
  });
});

test('rejects a stale release install instead of replacing a concurrent installation', async () => {
  const content = Buffer.from('PK\u0003\u0004verified-package');
  const checksum = createHash('sha256').update(content).digest('hex');
  const oldChecksum = 'b'.repeat(64);
  let snapshotReads = 0;
  let updates = 0;
  let objectRemoved = 0;
  const artifacts: MarketplaceArtifactStore = {
    async put() {
      return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: true };
    },
    async read() { throw new Error('not used'); },
    async remove() { objectRemoved += 1; },
    async prepareInstallation() { return { release_path: 'D:/packages/community-directory' }; },
  };
  const initial = installationRow('40', oldChecksum, '1');
  const concurrent = installationRow('41', 'c'.repeat(64), '2');
  const runTransaction = async <T,>(
    _context: TransactionContext,
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> => operation({
    async query(sql: string) {
      if (sql.includes('FROM package_installations AS installation')) {
        snapshotReads += 1;
        return { rows: [snapshotReads === 1 ? initial : concurrent], rowCount: 1 };
      }
      if (sql.includes('UPDATE package_installations') || sql.includes('INSERT INTO package_installations')) updates += 1;
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient);
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    artifacts,
    releaseFetch(content, checksum),
    runTransaction,
  );

  await assert.rejects(
    service.install('9', 'community-directory', '42'),
    MarketplaceInstallationConflictError,
  );
  assert.equal(updates, 0);
  assert.equal(objectRemoved, 0);
});

test('treats a concurrently staged identical release as an idempotent success', async () => {
  const content = Buffer.from('PK\u0003\u0004verified-package');
  const checksum = createHash('sha256').update(content).digest('hex');
  let stateReads = 0;
  let writes = 0;
  const candidateRow = installationRow('42', checksum, '1');
  const runTransaction = async <T,>(
    _context: TransactionContext,
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> => operation({
    async query(sql: string) {
      if (sql.includes('FROM package_installations AS installation')) {
        stateReads += 1;
        return { rows: stateReads === 1 ? [] : [candidateRow], rowCount: stateReads === 1 ? 0 : 1 };
      }
      if (sql.includes('UPDATE package_installations') || sql.includes('INSERT INTO package_installations')) writes += 1;
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient);
  const artifacts: MarketplaceArtifactStore = {
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: false }; },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('must not clean a referenced object'); },
    async prepareInstallation() { return { release_path: 'D:/packages/community-directory' }; },
  };
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    artifacts,
    releaseFetch(content, checksum),
    runTransaction,
  );

  assert.equal((await service.install('9', 'community-directory', '42')).status, 'staged');
  assert.equal(writes, 0);
});

test('treats an already installed identical release as an idempotent success', async () => {
  const content = Buffer.from('PK\u0003\u0004verified-package');
  const checksum = createHash('sha256').update(content).digest('hex');
  let writes = 0;
  const installed = { ...installationRow('42', checksum, '1'), status: 'installed' as const };
  const runTransaction = async <T,>(
    _context: TransactionContext,
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> => operation({
    async query(sql: string) {
      if (sql.includes('FROM package_installations AS installation')) return { rows: [installed], rowCount: 1 };
      if (sql.includes('UPDATE package_installations') || sql.includes('INSERT INTO package_installations')) writes += 1;
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient);
  const artifacts: MarketplaceArtifactStore = {
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: false }; },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('must not clean a referenced object'); },
    async prepareInstallation() { return { release_path: 'D:/packages/community-directory' }; },
  };
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    artifacts,
    releaseFetch(content, checksum),
    runTransaction,
  );

  assert.deepEqual(await service.install('9', 'community-directory', '42'), {
    package_key: 'community-directory', version: '1.2.3', status: 'installed', restart_required: false,
  });
  assert.equal(writes, 0);
});

test('single-flights an exact install and rejects competing releases before downloading', async () => {
  const content = Buffer.from('PK\u0003\u0004verified-package');
  const checksum = createHash('sha256').update(content).digest('hex');
  const baseFetch = releaseFetch(content, checksum);
  let metadataRequests = 0;
  let releaseMetadata: (() => void) | undefined;
  const metadataGate = new Promise<void>((resolve) => { releaseMetadata = resolve; });
  const fetchImplementation = (async (input: URL | RequestInfo, init?: RequestInit) => {
    if (!String(input).endsWith('/download')) {
      metadataRequests += 1;
      await metadataGate;
    }
    return baseFetch(input, init);
  }) as typeof fetch;
  const artifacts: MarketplaceArtifactStore = {
    async put() { return { object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`, sha256: checksum, size: content.length, created: true }; },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('not used'); },
    async prepareInstallation() { return { release_path: 'D:/packages/community-directory' }; },
  };
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    artifacts,
    fetchImplementation,
    async (_context, operation) => operation({
      async query(sql: string) {
        if (sql.includes('FROM package_installations AS installation')) return { rows: [], rowCount: 0 };
        return { rows: [], rowCount: 1 };
      },
    } as unknown as PoolClient),
  );

  const first = service.install('9', 'community-directory', '42');
  const duplicate = service.install('10', 'community-directory', '42');
  await assert.rejects(service.install('9', 'community-directory', '43'), MarketplaceInstallBusyError);
  assert.equal(metadataRequests, 1);
  releaseMetadata?.();
  const [firstResult, duplicateResult] = await Promise.all([first, duplicate]);
  assert.deepEqual(duplicateResult, firstResult);
  assert.equal(metadataRequests, 1);
});

test('stops an oversized Marketplace download without trusting Content-Length', async () => {
  const megabyte = new Uint8Array(1024 * 1024);
  let pulls = 0;
  let cancelled = false;
  const fetchImplementation = (async (input: URL | RequestInfo) => {
    if (!String(input).endsWith('/download')) {
      return Response.json({
        release_id: '42',
        package_id: '7',
        package_key: 'community-directory',
        package_type: 'module',
        version: '1.2.3',
        artifact_sha256: 'a'.repeat(64),
        manifest: {
          key: 'community-directory',
          type: 'module',
          name: 'Community Directory',
          summary: 'A directory module.',
          version: '1.2.3',
          hostApi: 1,
          allowedScopes: ['network'],
          dependencies: [],
          serverEntry: 'server.mjs',
        },
      });
    }
    return new Response(new ReadableStream({
      pull(controller) {
        pulls += 1;
        controller.enqueue(megabyte);
      },
      cancel() { cancelled = true; },
    }));
  }) as typeof fetch;
  const service = new MarketplaceClientService(
    { MARKETPLACE_URL: 'https://market.alumnicommons.com' },
    unusedArtifacts(),
    fetchImplementation,
    async (_context, operation) => operation({
      async query() { return { rows: [], rowCount: 0 }; },
    } as unknown as PoolClient),
  );

  await assert.rejects(
    service.install('9', 'community-directory', '42'),
    MarketplaceClientIntegrityError,
  );
  assert.ok(pulls >= 51 && pulls <= 52, `expected a bounded stream read, received ${pulls} chunks`);
  assert.equal(cancelled, true);
});

function unusedArtifacts(): MarketplaceArtifactStore {
  return {
    async put() { throw new Error('not used'); },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('not used'); },
    async prepareInstallation() { throw new Error('not used'); },
  };
}

function releaseFetch(content: Buffer, checksum: string): typeof fetch {
  return (async (input: URL | RequestInfo) => String(input).endsWith('/download')
    ? new Response(Uint8Array.from(content))
    : Response.json({
      release_id: '42',
      package_id: '7',
      package_key: 'community-directory',
      package_type: 'module',
      version: '1.2.3',
      artifact_sha256: checksum,
      manifest: {
        key: 'community-directory', type: 'module', name: 'Community Directory', summary: 'A directory module.',
        version: '1.2.3', hostApi: 1, allowedScopes: ['network'], dependencies: [], serverEntry: 'server.mjs',
      },
    })) as typeof fetch;
}

function installationRow(releaseId: string, checksum: string, revision: string) {
  return {
    id: '1', package_key: 'community-directory', package_type: 'module' as const,
    marketplace_release_id: releaseId, version: '1.2.3',
    artifact_object_key: `${checksum.slice(0, 2)}/${checksum.slice(2)}`,
    artifact_sha256: checksum, status: 'staged' as const, revision,
    manifest: {
      key: 'community-directory', type: 'module' as const, name: 'Community Directory', summary: 'A directory module.',
      version: '1.2.3', hostApi: 1, allowedScopes: ['network'] as const, dependencies: [], serverEntry: 'server.mjs',
    },
  };
}
