import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import type { PluginArtifactStore, ThemeArtifactStore, LanguageArtifactStore } from '@platform/marketplace-client';
import {
  PluginMarketplaceClientService, ThemeMarketplaceClientService, LanguageMarketplaceClientService,
  MarketplaceClientUnavailableError, MarketplaceClientIntegrityError,
} from './runtime.ts';

const artifacts = {
  async put() { throw new Error('Body validation must precede artifact writes'); },
  async read() { throw new Error('Unexpected artifact read'); },
  async remove() { throw new Error('Unexpected artifact deletion'); },
  async prepareInstallation() { throw new Error('Unexpected artifact preparation'); },
} as PluginArtifactStore & ThemeArtifactStore & LanguageArtifactStore;
const transaction = async <T,>(): Promise<T> => { throw new Error('Metadata selection does not use the database'); };
const verifier = { verify: () => true } as const;
const constructors = [PluginMarketplaceClientService, ThemeMarketplaceClientService, LanguageMarketplaceClientService] as const;
const bytes = Buffer.from(JSON.stringify({ stable_version: '1.0.0', stable_release_id: '4' }));

for (const Constructor of constructors) {
  const family = Constructor === PluginMarketplaceClientService ? 'plugin' : Constructor === ThemeMarketplaceClientService ? 'theme' : 'language';
  test(`${Constructor.name}: malformed, missing, partial and oversized metadata releases admission for a fresh retry`, async () => {
    const responses = [
      () => new Response(null),
      () => new Response('{'),
      () => new Response(new Uint8Array([0xff])),
      () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('partial response')); } })),
      () => new Response(bytes, { headers: { 'content-length': String(bytes.length + 1) } }),
      () => new Response(bytes, { headers: { 'content-length': String(bytes.length - 1) } }),
      () => new Response(bytes, { headers: { 'content-length': '+1' } }),
      () => new Response(bytes, { headers: { 'content-length': '01' } }),
      () => new Response(bytes, { headers: { 'content-length': '1.5' } }),
      () => new Response(bytes, { headers: { 'content-length': '9007199254740992' } }),
      () => new Response(bytes, { headers: { 'content-length': String(1024 * 1024 + 1) } }),
      () => new Response(new Uint8Array(1024 * 1024 + 1)),
    ];
    for (const response of responses) {
      let requests = 0;
      const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts,
        async () => { requests += 1; return requests === 1 ? response() : new Response(bytes); }, transaction, verifier);
      await assert.rejects(service.updateCandidate('1', 'sample', 'stable'), MarketplaceClientUnavailableError);
      assert.equal(requests, 1, 'Consumed or malformed bodies must never replay the HTTP request');
      assert.deepEqual(await service.updateCandidate('1', 'sample', 'stable'), { releaseId: '4', version: '1.0.0' });
      assert.equal(requests, 2);
    }
  });

  test(`${Constructor.name}: oversized streaming data cancels and does not read another chunk`, async () => {
    let cancelled = 0;
    let pulls = 0;
    const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts,
      async () => new Response(new ReadableStream({
        pull(controller) { pulls += 1; controller.enqueue(new Uint8Array(1024 * 1024 + 1)); },
        cancel() { cancelled += 1; },
      }, { highWaterMark: 0 })), transaction, verifier);
    await assert.rejects(service.updateCandidate('1', 'sample', 'stable'), MarketplaceClientUnavailableError);
    assert.equal(pulls, 1);
    assert.equal(cancelled, 1);
  });

  test(`${Constructor.name}: compressed wire lengths are distinct from bounded decoded bytes`, async () => {
    const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts,
      async () => new Response(bytes, { headers: { 'content-encoding': 'gzip', 'content-length': '20' } }), transaction, verifier);
    assert.deepEqual(await service.updateCandidate('1', 'sample', 'stable'), { releaseId: '4', version: '1.0.0' });
  });

  test(`${Constructor.name}: native Fetch gzip decoding preserves valid metadata`, async () => {
    const compressed = gzipSync(bytes);
    let requests = 0;
    const server = createServer((_request, response) => {
      requests += 1;
      response.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip',
        'content-length': String(compressed.length), connection: 'close' });
      response.end(compressed);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject); server.listen(0, '127.0.0.1', resolve);
      });
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts,
        async (_input, init) => fetch(`http://127.0.0.1:${address.port}`, init), transaction, verifier);
      assert.deepEqual(await service.updateCandidate('1', 'sample', 'stable'), { releaseId: '4', version: '1.0.0' });
      assert.equal(requests, 1);
    } finally {
      server.closeAllConnections();
      if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  test(`${Constructor.name}: a rejected response awaits cleanup even when cancellation fails`, async () => {
    let cancelled = 0;
    const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts,
      async () => new Response(new ReadableStream({ cancel() { cancelled += 1; throw new Error('cleanup failed'); } }), { status: 403 }),
      transaction, verifier);
    await assert.rejects(service.updateCandidate('1', 'sample', 'stable'), MarketplaceClientUnavailableError);
    assert.equal(cancelled, 1);
  });

  test(`${Constructor.name}: archive bytes stop at the signed ceiling before storage or staging`, async () => {
    const archive = Buffer.from('PK\u0003\u0004');
    const manifest = { key: 'sample', name: 'Sample', summary: 'Sample extension', author: 'Test', version: '1.0.0',
      hostApi: 1, allowedScopes: ['platform'], dependencies: [],
      ...(family === 'plugin' ? { serverEntry: 'server.mjs' } : family === 'theme'
        ? { slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' }
        : { locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', catalogs: [] }) };
    const release = { release_id: '4', [`${family}_id`]: '1', [`${family}_key`]: 'sample', version: '1.0.0',
      artifact_sha256: createHash('sha256').update(archive).digest('hex'), artifact_size: archive.length,
      attestation_key_id: 'test', attestation_signature: 'a'.repeat(86), manifest };
    const failures = [
      () => new Response(null),
      () => new Response(archive.subarray(0, 3)),
      () => new Response(Buffer.concat([archive, Buffer.from([0])])),
      () => new Response(archive, { headers: { 'content-length': '5' } }),
      () => new Response(archive, { headers: { 'content-length': '3' } }),
      () => new Response('PKxx'),
      () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('archive interrupted')); } })),
      () => new Response(Buffer.concat([archive, Buffer.from([0])]), { headers: { 'content-encoding': 'gzip', 'content-length': '30' } }),
    ];
    for (const failedResponse of failures) {
      let metadataRequests = 0;
      let downloads = 0;
      const runTransaction: ConstructorParameters<typeof PluginMarketplaceClientService>[3] = async (_context, operation) => operation({
        async query(sql: string) {
          assert.ok(sql.includes('pg_advisory_xact_lock') || sql.includes(`FROM ${family}_installations`), 'No body failure may stage a release');
          return { rows: [], rowCount: 0 };
        },
      } as never);
      const service = new Constructor({ MARKETPLACE_URL: 'https://marketplace.invalid' }, artifacts, async (input) => {
        if (String(input).endsWith('/download')) { downloads += 1; return failedResponse(); }
        metadataRequests += 1; return Response.json(release);
      }, runTransaction, verifier);
      await assert.rejects(service.install('1', 'sample', '4'), MarketplaceClientIntegrityError);
      assert.equal(metadataRequests, 1);
      assert.equal(downloads, 1, 'Invalid archives must never be fetched again by transport retries');
    }
  });
}
