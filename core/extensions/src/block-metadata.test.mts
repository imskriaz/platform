import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { parseBlockMetadata, BLOCK_METADATA_LIMITS } from './block-metadata.ts';

test('metadata keeps Unicode names, independent locks and complete device visibility without retaining mutable input', () => {
  assert.deepEqual(parseBlockMetadata({}), {});
  const input = { name: 'পরিচিতি 🙂', lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } };
  const parsed = parseBlockMetadata(input);
  assert.deepEqual(parsed, input);
  input.lock.move = false; input.visibility.mobile = true;
  assert.equal(parsed.lock?.move, true); assert.equal(parsed.visibility?.mobile, false);
  assert.equal(parseBlockMetadata({ name: '🙂'.repeat(BLOCK_METADATA_LIMITS.nameCharacters) }).name?.length, BLOCK_METADATA_LIMITS.nameCharacters * 2);
  const foreign = vm.runInNewContext('({ lock: { move: false, remove: true } })');
  assert.deepEqual(parseBlockMetadata(foreign), { lock: { move: false, remove: true } });
});

test('malformed, partial and oversized metadata cannot enter the canonical document', () => {
  for (const value of [undefined, null, [], new Date(), true, { extra: false }, { name: '' }, { name: ' padded' }, { name: 'padded ' },
    { name: '\u00a0' }, { name: '\u007f' }, { name: '\ud800' }, { name: '\udfff' }, { name: 'line\nbreak' }, { name: '🙂'.repeat(81) }, { name: 'x'.repeat(100_000) },
    { lock: {} }, { lock: { move: true } }, { lock: { move: 'true', remove: false } }, { lock: { move: false, remove: false, content: true } },
    { visibility: { mobile: true, tablet: true } }, { visibility: { mobile: true, tablet: true, desktop: null } },
    { visibility: { mobile: true, tablet: true, desktop: true, other: true } }, { name: undefined }, { lock: undefined }, { visibility: undefined }]) {
    assert.throws(() => parseBlockMetadata(value), /metadata is invalid/u);
  }
});

test('validation rejects accessors, symbols and inherited metadata without executing them', () => {
  let calls = 0;
  const accessor = Object.defineProperty({}, 'name', { enumerable: true, get() { calls++; return 'unsafe'; } });
  const symbol = Object.defineProperty({}, Symbol.toStringTag, { enumerable: true, get() { calls++; return 'Object'; } });
  for (const value of [accessor, symbol, Object.create({ name: 'inherited' }), { lock: Object.create({ move: false, remove: false }) }, Object.defineProperty({}, 'name', { value: 'hidden' })]) {
    assert.throws(() => parseBlockMetadata(value));
  }
  assert.equal(calls, 0);
});
