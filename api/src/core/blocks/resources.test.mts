import assert from 'node:assert/strict';
import test from 'node:test';
import type { Block } from '@platform/api-client';
import { normalizeBlockResourceContent, validateBlockResourceTree } from './resources.ts';

const block = (id: string, type: string, parent: string | null = null, content = {}): Block => ({ client_id: id, block_type: type, parent_client_id: parent, content, metadata: {}, sort_order: 0 });

test('Post block queries use the public endpoint normalization and reject unsupported or excessive selectors', () => {
  assert.deepEqual(normalizeBlockResourceContent({ search: ' term ', limit: 5 }, 'core.query'), { search: 'term', limit: 5, offset: 0 });
  for (const content of [{ limit: 21 }, { limit: '5' }, { search: 'term', category: 'category' }, { post_id: '9223372036854775808' }, { offset: -1 }, { category: '../unsafe' }]) assert.throws(() => normalizeBlockResourceContent(content, 'core.query'), /configuration/u);
  assert.deepEqual(normalizeBlockResourceContent({ post_id: '12' }, 'core.post-card'), { post_id: '12' });
});

test('Form Input binds once inside its own Form; orphan drafts remain repairable and repeated respondent sessions are rejected', () => {
  const form = block('form', 'core.form', null, { form_id: '1' });
  const input = block('input', 'core.input', 'form', { field_key: 'name' });
  validateBlockResourceTree([form, input]); validateBlockResourceTree([block('repair', 'core.input')]);
  assert.throws(() => validateBlockResourceTree([input]), /inside a Form/u);
  assert.throws(() => validateBlockResourceTree([form, input, { ...input, client_id: 'duplicate' }]), /only once/u);
  assert.throws(() => validateBlockResourceTree([block('query', 'core.query'), { ...form, parent_client_id: 'query' }]), /repeated/u);
  assert.throws(() => validateBlockResourceTree([block('query', 'core.query'), block('nested', 'core.query', 'query')]), /another Query/u);
  assert.throws(() => validateBlockResourceTree(Array.from({ length: 21 }, (_, index) => block(`form_${index}`, 'core.form'))), /bound/u);
  assert.throws(() => validateBlockResourceTree(Array.from({ length: 21 }, (_, index) => block(`pattern_${index}`, 'core.pattern'))), /bound/u);
});
