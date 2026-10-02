import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePluginPostOrder, validatePluginPostChange } from './plugin-host-hooks.ts';

test('public ordering projection permits only an immutable permutation of authorized IDs', () => {
  const value = validatePluginPostOrder({ ids: ['2', '1'] }, ['1', '2']);
  assert.ok(Object.isFrozen(value) && Object.isFrozen(value.ids));
  assert.deepEqual(validatePluginPostOrder({ ids: [] }, []).ids, []);
  for (const invalid of [{ ids: ['1'] }, { ids: ['1', '3'] }, { ids: ['1', '1'] }, { ids: ['0', '2'] }, { ids: ['1', '2'], title: 'private' }]) {
    assert.throws(() => validatePluginPostOrder(invalid, ['1', '2']), /invalid/u);
  }
  assert.throws(() => validatePluginPostOrder({ ids: Array.from({ length: 101 }, (_, index) => String(index + 1)) }), /invalid/u);
});

test('change projection rejects private fields, malformed identity, missing revision and oversized values', () => {
  const change = { change: 'updated', post_id: '1', post_type: 'post', revision: 'a'.repeat(64) };
  assert.ok(Object.isFrozen(validatePluginPostChange(change)));
  assert.deepEqual(validatePluginPostChange({ change: 'deleted', post_id: '1' }), { change: 'deleted', post_id: '1' });
  for (const invalid of [{ ...change, actor: '2' }, { ...change, body: 'private' }, { ...change, post_id: '01' },
    { ...change, revision: undefined }, { ...change, post_type: 'x'.repeat(129) }, { ...change, revision: '\n' },
    { change: 'deleted', post_id: '1', revision: 'retained' }]) assert.throws(() => validatePluginPostChange(invalid), /invalid/u);
});
