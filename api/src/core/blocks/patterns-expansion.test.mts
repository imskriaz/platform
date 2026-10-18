import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { BlockTree } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import { expandBlockPatternReferences, readPublishedBlockPatterns } from './patterns-expansion.ts';
import { BlockPatternNotFoundError, InvalidBlockPatternError } from './patterns-types.ts';

const id = 'c9df0e0e-3931-43cd-8b5f-ff9bcdd9beaa';
const fragment = [{ client_id: 'content', parent_client_id: null, block_type: 'missing.plugin', sort_order: 0, content: { opaque: { authored: 'Preserved' } }, metadata: {} }];
const pattern = { id, revision: 'B'.repeat(43), blocks: fragment };
const tree: BlockTree = { post_id: '42', revision: 'A'.repeat(43), blocks: [
  { client_id: 'first', parent_client_id: null, block_type: 'core.pattern', sort_order: 0, content: { pattern_id: id }, metadata: { visibility: { mobile: false, tablet: true, desktop: true } } },
  { client_id: 'second', parent_client_id: null, block_type: 'core.pattern', sort_order: 1, content: { pattern_id: id }, metadata: {} },
] };
test('synchronized expansion batches exact published resources and gives each instance stable unique canonical IDs', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const client = { query: async (sql: string, values: unknown[]) => { calls.push({ sql, values }); return { rows: [pattern] }; } } as unknown as PoolClient;
  const loaded = await readPublishedBlockPatterns(client, { network_id: '7', site_id: '8' } as TenantContext, [id, id]);
  assert.equal(calls.length, 1); assert.deepEqual(calls[0]?.values, ['7', '8', [id]]);
  assert.match(calls[0]!.sql, /published_revision.*FOR KEY SHARE/su);
  const before = structuredClone(tree), expanded = expandBlockPatternReferences(tree, loaded);
  assert.deepEqual(tree, before); assert.equal(expanded.blocks.length, 4);
  assert.notEqual(expanded.blocks[1]?.client_id, expanded.blocks[3]?.client_id);
  assert.deepEqual(expandBlockPatternReferences(tree, loaded), expanded);
  assert.deepEqual(expanded.blocks[0]?.metadata, tree.blocks[0]?.metadata);
  assert.deepEqual(expanded.blocks[1]?.content, fragment[0]?.content);
  assert.equal(expanded.blocks[1]?.parent_client_id, 'first');
  assert.notEqual(expanded.revision, tree.revision);
  assert.notEqual(expandBlockPatternReferences(tree, new Map([[id, { ...pattern, revision: 'C'.repeat(43) }]])).revision, expanded.revision);
});
test('missing/unpublished references, recursion, owned child collisions and expanded bounds fail closed', async () => {
  await assert.rejects(readPublishedBlockPatterns({ query: async () => ({ rows: [] }) } as unknown as PoolClient, { network_id: '7', site_id: '8' } as TenantContext, [id]), BlockPatternNotFoundError);
  assert.throws(() => expandBlockPatternReferences(tree, new Map()), BlockPatternNotFoundError);
  assert.throws(() => expandBlockPatternReferences(tree, new Map([[id, { ...pattern, blocks: [tree.blocks[0]!] }]])), InvalidBlockPatternError);
  assert.throws(() => expandBlockPatternReferences({ ...tree, blocks: [...tree.blocks, { ...fragment[0]!, parent_client_id: 'first' }] }, new Map([[id, pattern]])), InvalidBlockPatternError);
  const large = Array.from({ length: 500 }, (_, index) => ({ ...fragment[0]!, client_id: `item-${index}`, sort_order: index }));
  assert.throws(() => expandBlockPatternReferences(tree, new Map([[id, { ...pattern, blocks: large }]])), InvalidBlockPatternError);
  const repeated: BlockTree = { ...tree, blocks: [{ ...tree.blocks[0]!, block_type: 'core.query', content: { limit: 10 } }, { ...tree.blocks[1]!, parent_client_id: 'first', sort_order: 0 }] };
  assert.throws(() => expandBlockPatternReferences(repeated, new Map([[id, { ...pattern, blocks: [{ ...fragment[0]!, block_type: 'core.form', content: { form_id: '1' } }] }]])), /Forms cannot be repeated/u);
});
test('inherited published pages may resolve only the pattern references present in their source tree', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const client = { query: async (sql: string, values: unknown[]) => { calls.push({ sql, values }); return { rows: calls.length === 1 ? [] : [pattern] }; } } as unknown as PoolClient;
  await readPublishedBlockPatterns(client, { network_id: '7', site_id: '8' } as TenantContext, [id], '42');
  assert.deepEqual(calls[0]?.values, ['7', '8', [id]]);
  assert.deepEqual(calls[1]?.values, ['42', [id]]);
  assert.match(calls[1]!.sql, /published_block_patterns/u);
  assert.doesNotMatch(calls[0]!.sql, /OR EXISTS/u);
});
