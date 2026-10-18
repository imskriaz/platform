import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockPreview, BlockTree, Post, UpdatePostInput } from '@platform/api-client';
import { blockPreviewTree, samePageBlocks, savedPostMatchesInput } from './contentPersistence.ts';

const blocks: BlockTree = { post_id: '11', revision: 'a'.repeat(43), blocks: [{ metadata: {}, client_id: 'title', block_type: 'core.heading', parent_client_id: null, sort_order: 0, content: { text: 'Saved', level: 2 } }] };
const input: UpdatePostInput = { revision: 'a'.repeat(43), parent_post_id: null, menu_order: 0, locale: 'en', translation_post_id: null, title: ' Title ', slug: 'TITLE', excerpt: ' Summary ', body_markdown: '', expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: ['3', '2'], tag_term_ids: [], distribution_site_ids: [], status: 'published', visibility: 'public', published_at: null, blocks: { revision: blocks.revision, blocks: blocks.blocks } };
const saved = { id: '11', parent_post_id: null, menu_order: 0, locale: 'en', title: 'Title', slug: 'title', excerpt: 'Summary', body_markdown: '', category_term_ids: ['2', '3'], tag_term_ids: [], distribution_site_ids: [], status: 'published', visibility: 'public', published_at: '2026-10-12T00:00:00.000Z', translations: [] } as unknown as Post;

test('server preview admits only the owning revision and safe canonical render tree', () => {
  const result: BlockPreview = { post_id: blocks.post_id, revision: blocks.revision, source_revision: 'b'.repeat(43), visible_client_ids: ['title'], unavailable_client_ids: [], rendered_blocks: blocks.blocks };
  assert.deepEqual(blockPreviewTree(result, blocks), blocks);
  for (const change of [ { post_id: '12' }, { revision: 'c'.repeat(43) }, { source_revision: 'bad' }, { rendered_blocks: [{ ...blocks.blocks[0]!, parent_client_id: 'missing' }] }, { rendered_blocks: [{ ...blocks.blocks[0]!, content: { conditions: [] } }] } ]) {
    assert.throws(() => blockPreviewTree({ ...result, ...change }, blocks));
  }
});

test('uncertain publication requires matching canonical metadata and the entire owner tree', () => {
  assert.equal(savedPostMatchesInput(saved, input, blocks), true);
  assert.equal(savedPostMatchesInput(saved, input), false);
  assert.equal(savedPostMatchesInput(saved, input, { ...blocks, post_id: '12' }), false);
  assert.equal(savedPostMatchesInput({ ...saved, visibility: 'private' }, input, blocks), false);
  assert.equal(savedPostMatchesInput(saved, input, { ...blocks, blocks: [{ ...blocks.blocks[0]!, content: { text: 'Other author' } }] }), false);
  assert.equal(savedPostMatchesInput(saved, { ...input, published_at: '2026-10-15T00:00:00.000Z' }, blocks), false);
});

test('block comparison tolerates database key order but retains identity, nesting and sibling order', () => {
  assert.equal(samePageBlocks(blocks.blocks, [{ ...blocks.blocks[0]!, content: { level: 2, text: 'Saved' } }]), true);
  for (const changed of [{ client_id: 'other' }, { parent_client_id: 'other' }, { sort_order: 1 }, { block_type: 'core.text' }]) {
    assert.equal(samePageBlocks(blocks.blocks, [{ ...blocks.blocks[0]!, ...changed }]), false);
  }
});
