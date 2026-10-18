import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockPattern, BlockTree, BlockTypeDefinition } from '@platform/api-client';
import type { PageBuilderInsertion } from '@platform/ui/page-builder';
import { applyResourcePattern, applyResourceTree, nearestFormClientId } from './BlockResourcePicker.tsx';

const definition = (key: string): BlockTypeDefinition => ({ key, owner: 'core', label: key, category: 'Content', icon: 'box', supports: [], render_type: 'component' });
const tree = (blockType = 'core.text', content: Record<string, unknown> = { text: '' }): BlockTree => ({ post_id: '1', revision: 'A'.repeat(43), blocks: [{ client_id: 'block_empty', block_type: blockType, parent_client_id: null, sort_order: 0, content, metadata: {} }] });

test('resource replacement consumes the empty text placeholder', () => {
  const placement: PageBuilderInsertion = { referenceId: 'block_empty', position: 'after', replaceEmpty: true };
  const result = applyResourceTree(tree(), definition('core.form'), placement, { form_id: '17' });
  assert.equal(result.selectedId, 'block_empty');
  assert.equal(result.tree.blocks.length, 1);
  assert.equal(result.tree.blocks[0]!.block_type, 'core.form');
});

test('copied and synchronized patterns replace empty targets and respect contextual nesting without partial writes', () => {
  const baseline = tree();
  const pattern: BlockPattern = { id: 'c9df0e0e-3931-43cd-8b5f-ff9bcdd9beaa', translation_group_id: 'c9df0e0e-3931-43cd-8b5f-ff9bcdd9beaa', locale: 'en', description: '', mode: 'synced', revision: 'B'.repeat(43), published_revision: 'B'.repeat(43), name: 'Saved', blocks: [{ ...baseline.blocks[0]!, client_id: 'pattern-content', content: { text: 'Saved content' } }], published_blocks: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  const placement: PageBuilderInsertion = { referenceId: 'block_empty', position: 'after', replaceEmpty: true };
  assert.equal(applyResourcePattern(baseline, pattern, 'synced', placement).tree.blocks[0]!.client_id, 'block_empty');
  const copied = applyResourcePattern(baseline, pattern, 'copied', placement);
  assert.equal(copied.tree.blocks.length, 1); assert.equal(copied.tree.blocks[0]!.content.text, 'Saved content');
  const nested = applyResourcePattern(tree('core.container', {}), pattern, 'copied', { referenceId: 'block_empty', position: 'inside' });
  assert.equal(nested.tree.blocks.find(node => node.client_id === nested.selectedId)!.parent_client_id, 'block_empty');
  assert.throws(() => applyResourcePattern(baseline, { ...pattern, published_revision: null }, 'synced', placement));
  assert.throws(() => applyResourcePattern(baseline, pattern, 'copied', { ...placement, referenceId: 'missing' }));
  assert.deepEqual(baseline, tree());
});

test('nested Input resolves the Form resource identity rather than its block identity', () => {
  const baseline = tree('core.form', { form_id: '17' });
  assert.equal(nearestFormClientId(baseline, { referenceId: 'block_empty', position: 'inside' }), '17');
  assert.equal(nearestFormClientId(baseline, { referenceId: 'block_empty', position: 'after' }), undefined);
});

test('resource transform keeps the selected client id', () => {
  const result = applyResourceTree(tree('core.text', { text: 'old' }), definition('core.post-card'), { referenceId: 'block_empty', position: 'inside' }, { post_id: '9' }, 'block_empty');
  assert.equal(result.selectedId, 'block_empty');
  assert.equal(result.tree.blocks[0]!.block_type, 'core.post-card');
  assert.deepEqual(result.tree.blocks[0]!.content, { post_id: '9' });
});
