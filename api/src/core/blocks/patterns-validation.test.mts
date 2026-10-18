import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostCommandKey, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';
import { validateBlockPatternInput } from './patterns-validation.ts';
import { validateBlockNoteInput } from './notes-validation.ts';
import { InvalidBlockPatternError } from './patterns-types.ts';
import { InvalidBlockNoteError } from './notes-types.ts';

const block = { client_id: 'root', parent_client_id: null, block_type: 'core.text', sort_order: 0, content: { text: 'Authored' }, metadata: {} };
test('patterns validate complete canonical fragments, languages, explicit semantics and immutable creation lifetime', () => {
  const input = { command_key: createPostCommandKey(), translation_group_id: null, locale: 'bn', name: 'বাংলা', description: '', mode: 'synced' as const, blocks: [block] };
  const result = validateBlockPatternInput(input, true);
  assert.deepEqual(result, input); assert.notEqual(result.blocks, input.blocks);
  for (const changed of [{ ...input, command_key: createPostCommandKey(Date.now() - postCreationCommandPolicy.lifetimeMs) },
    { ...input, mode: 'unknown' }, { ...input, locale: 'English' }, { ...input, name: ' padded' }, { ...input, name: '😀'.repeat(101) },
    { ...input, blocks: [] }, { ...input, blocks: [{ ...block, metadata: null }] }, { ...input, blocks: [{ ...block, block_type: 'core.pattern', content: { pattern_id: 'foreign' } }] },
    { ...input, blocks: [{ ...block, notes: 'Private' }] }, { ...input, blocks: [{ ...block, parent_client_id: 'missing' }] },
    { ...input, blocks: Array.from({ length: 501 }, (_, index) => ({ ...block, client_id: `block-${index}`, sort_order: index })) }]) {
    assert.throws(() => validateBlockPatternInput(changed, true), InvalidBlockPatternError);
  }
});
test('notes preserve plain multiline text and reject private unbounded/malformed authoring records', () => {
  const input = { command_key: createPostCommandKey(), client_id: 'root', body: '<script>literal text</script>\nSecond line', reply_to: null };
  assert.deepEqual(validateBlockNoteInput(input, true), input);
  for (const changed of [{ ...input, body: ' ' }, { ...input, body: '😀'.repeat(2001) }, { ...input, body: 'bad\u0001' },
    { ...input, client_id: 'invalid id' }, { ...input, reply_to: 'missing' }, { ...input, command_key: createPostCommandKey(Date.now() - postCreationCommandPolicy.lifetimeMs) },
    { ...input, public: true }]) assert.throws(() => validateBlockNoteInput(changed, true), InvalidBlockNoteError);
  assert.throws(() => validateBlockNoteInput({ revision: 'A'.repeat(43), body: 'Text', resolved: 'false' }, false), InvalidBlockNoteError);
});
