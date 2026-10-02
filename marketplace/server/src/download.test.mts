import assert from 'node:assert/strict';
import { once } from 'node:events';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import test from 'node:test';
import { MarketplaceArtifactError } from './errors.ts';
import {
  FileMarketplaceDownloadStore,
  MarketplaceDownloadGate,
  pipeMarketplaceDownload,
} from './download.ts';

test('opens an artifact as a bounded stream without materializing the file', async (context) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marketplace-download-'));
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const objectKey = `ab/${'1'.repeat(62)}`;
  const content = Buffer.from('PK\u0003\u0004streamed-marketplace-artifact');
  await fs.mkdir(path.join(root, 'ab'));
  await fs.writeFile(path.join(root, objectKey), content);

  const download = await new FileMarketplaceDownloadStore(root).open(objectKey);
  assert.equal(Buffer.isBuffer(download.content), false);
  assert.equal(download.size, content.length);
  const chunks: Buffer[] = [];
  for await (const chunk of download.content) chunks.push(Buffer.from(chunk));
  assert.deepEqual(Buffer.concat(chunks), content);
});

test('download roots reject absent, relative and filesystem-root configuration before opening files', async () => {
  const key = `ab/${'1'.repeat(62)}`;
  for (const root of ['', 'relative/publisher', path.parse(process.cwd()).root]) {
    await assert.rejects(new FileMarketplaceDownloadStore(root).open(key), MarketplaceArtifactError);
  }
});

test('rejects invalid keys and artifacts outside the supported size bound', async (context) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marketplace-download-'));
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = new FileMarketplaceDownloadStore(root);
  await assert.rejects(store.open('../outside'), MarketplaceArtifactError);

  const objectKey = `cd/${'2'.repeat(62)}`;
  await fs.mkdir(path.join(root, 'cd'));
  await fs.writeFile(path.join(root, objectKey), Buffer.from('PK'));
  await assert.rejects(store.open(objectKey), MarketplaceArtifactError);
});

test('download gate fails fast at its bounded concurrency limit', () => {
  const gate = new MarketplaceDownloadGate(2);
  const first = gate.acquire();
  const second = gate.acquire();
  assert.ok(first);
  assert.ok(second);
  assert.equal(gate.acquire(), undefined);
  first();
  assert.ok(gate.acquire());
  first();
});

test('pipeline destroys the source when the client disconnects', async () => {
  const source = new Readable({
    read() {
      this.push(Buffer.alloc(64 * 1024));
    },
  });
  const destination = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
      this.destroy(new Error('client disconnected'));
    },
  });

  await assert.rejects(
    pipeMarketplaceDownload({ content: source, size: 64 * 1024 }, destination),
    /client disconnected/u,
  );
  if (!source.destroyed) await once(source, 'close');
  assert.equal(source.destroyed, true);
});
