import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { MarketplaceArtifactStore, MarketplaceInstallCandidate } from '@alumnicommons/marketplace-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import { MarketplaceClientService } from './runtime.ts';

test('requires a public Marketplace URL without an exposed listener port', () => {
  assert.throws(
    () => new MarketplaceClientService({ MARKETPLACE_URL: 'https://market.alumnicommons.com:3010' }),
    /without a public port/u,
  );
});

test('searches only the configured public Marketplace origin', async () => {
  const requests: string[] = [];
  const fetchImplementation = (async (input: URL | RequestInfo) => {
    requests.push(String(input));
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
      query: async (_sql: string, values?: readonly unknown[]) => {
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

function unusedArtifacts(): MarketplaceArtifactStore {
  return {
    async put() { throw new Error('not used'); },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('not used'); },
    async prepareInstallation() { throw new Error('not used'); },
  };
}
