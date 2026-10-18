import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgresBlockRepository, readTree, sameBlocks } from './repository.ts';
import { BlockRevisionConflictError } from './errors.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant: TenantContext = { network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'https://blocks.test', scope: 'site', status: 'public', origin: 'https://blocks.test', path_prefix: '/' };
const initial = { id: '1', post_id: '12', client_id: 'heading', parent_client_id: null, block_type: 'core.heading', sort_order: 0,
  content_json: { text: 'Authored' }, metadata_json: {} };

function fixture() {
  let rows = [structuredClone(initial)];
  let failure: Error | undefined;
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client = { query: async (sql: string, values: readonly unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes('SELECT origin_post_id')) return { rows: [{ origin_post_id: '12' }] };
    if (sql.includes('post.network_id::TEXT AS network_id')) return { rows: [{ network_id: '7', site_id: '8' }] };
    if (sql.includes('FOR UPDATE')) return { rows: [{ id: '12', author_user_id: '42', post_type: 'page' }] };
    if (sql.includes('DELETE FROM page_block')) { rows = []; return { rows: [] }; }
    if (sql.includes('INSERT INTO page_block')) {
      if (failure) throw failure;
      rows.push({ ...initial, id: String(rows.length + 1), client_id: String(values[3]), block_type: String(values[5]),
        sort_order: Number(values[6]), content_json: JSON.parse(String(values[7])), metadata_json: JSON.parse(String(values[8])) });
      return { rows: [{ id: String(rows.length) }] };
    }
    if (sql.includes('FROM page_block')) return { rows: structuredClone(rows) };
    return { rows: [] };
  } } as unknown as PoolClient;
  const repository = new PostgresBlockRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: '7', siteId: '8' });
    const before = structuredClone(rows);
    try { return await operation(client); } catch (error) { rows = before; throw error; }
  });
  return { repository, client, calls, read: () => readTree(client, '12', '7', '8'), fail: (error: Error) => { failure = error; },
    corrupt: (metadata: unknown) => { rows[0]!.metadata_json = metadata as {}; } };
}

test('metadata-only writes advance the tree fence, persist and replay an uncertain receipt once', async () => {
  const f = fixture();
  const before = await f.read();
  const metadata = { name: 'Authored heading', lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } };
  const blocks = [{ ...before.blocks[0]!, metadata }];
  let authorizations = 0;
  const authorize = async (client: PoolClient) => { assert.equal(client, f.client); authorizations += 1; };
  const saved = await f.repository.replace(tenant, '12', before.revision, blocks, undefined, authorize);
  assert.notEqual(saved.revision, before.revision);
  assert.deepEqual(saved.blocks[0]?.metadata, metadata);
  assert.deepEqual((await f.read()).blocks, saved.blocks);
  const reordered = [{ metadata, content: blocks[0]!.content, sort_order: 0, block_type: 'core.heading', parent_client_id: null, client_id: 'heading' }];
  assert.deepEqual(await f.repository.replace(tenant, '12', before.revision, reordered, undefined, authorize), saved);
  assert.equal(f.calls.filter(({ sql }) => sql.includes('DELETE FROM page_block')).length, 1);
  await assert.rejects(f.repository.replace(tenant, '12', before.revision, [{ ...blocks[0]!, metadata: {} }], undefined, authorize), BlockRevisionConflictError);
  assert.equal(authorizations, 3);
  assert.equal(f.calls.filter(({ sql }) => sql.includes('DELETE FROM page_block')).length, 1);
  const insert = f.calls.find(({ sql }) => sql.includes('INSERT INTO page_block'))!;
  assert.match(insert.sql, /metadata_json/u);
  assert.deepEqual(insert.values.slice(0, 3), ['7', '8', '12']);
});

test('trusted baseline reads reuse the owning transaction instead of opening a second connection', async () => {
  const f = fixture();
  const repository = new PostgresBlockRepository(async () => { throw new Error('A second transaction is forbidden'); });
  assert.deepEqual(await repository.get(tenant, '12', f.client), await f.read());
  const source = f.calls.find(({ sql }) => sql.includes('post.network_id::TEXT AS network_id'))!;
  assert.deepEqual(source.values, ['7', '8', '12']);
});

test('stored missing, malformed and partial metadata fails closed with repair guidance', async () => {
  for (const metadata of [undefined, null, [], { lock: { move: true } }, { visibility: { mobile: false, tablet: true } }, { name: ' padded ' }]) {
    const f = fixture(); f.corrupt(metadata);
    await assert.rejects(f.read(), /Stored block metadata is invalid; repair/u);
  }
});

test('authorization and storage failures leave the complete prior tree intact', async () => {
  for (const cause of ['authority', 'storage']) {
    const f = fixture(); const before = await f.read();
    if (cause === 'storage') f.fail(new Error('storage full'));
    await assert.rejects(f.repository.replace(tenant, '12', before.revision, [{ ...before.blocks[0]!, metadata: { name: 'Changed' } }], undefined,
      async () => { if (cause === 'authority') throw new Error('access revoked'); }), /storage full|access revoked/u);
    assert.deepEqual(await f.read(), before);
    if (cause === 'authority') assert.equal(f.calls.some(({ sql }) => sql.includes('DELETE FROM page_block')), false);
  }
});

test('semantic replay ignores JSON and array storage order while retaining every authored value', () => {
  const first = { client_id: 'first', parent_client_id: null, block_type: 'core.text', sort_order: 0,
    content: { nested: { z: 'Last', a: 'First' }, ordered: ['one', 'two'] }, metadata: { name: 'First', lock: { move: true, remove: false } } };
  const second = { ...first, client_id: 'second', sort_order: 1, metadata: {} };
  const replay = { ...first, content: { ordered: ['one', 'two'], nested: { a: 'First', z: 'Last' } }, metadata: { lock: { remove: false, move: true }, name: 'First' } };
  assert.equal(sameBlocks([first, second], [second, replay]), true);
  for (const changed of [
    { ...first, parent_client_id: 'second' }, { ...first, sort_order: 1 }, { ...first, block_type: 'core.heading' },
    { ...first, content: { ...first.content, ordered: ['two', 'one'] } }, { ...first, metadata: { name: 'Changed' } },
  ]) assert.equal(sameBlocks([first, second], [changed, second]), false);
});
