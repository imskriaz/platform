import assert from 'node:assert/strict';
import test from 'node:test';
import { formCopyFragment, pendingFormCopy } from './duplicationRecovery.ts';

test('copy recovery retains only command identity, preserving unrelated fragment state', () => {
  const command = { sourceId: '12', commandKey: '019abcde-0000-7000-8000-000000000000' };
  const hash = formCopyFragment('#other=kept', command);
  assert.deepEqual(pendingFormCopy(hash), command);
  assert.equal(formCopyFragment(hash, null), '#other=kept');
  assert.equal(pendingFormCopy(formCopyFragment('', command))?.sourceId, '12');
  for (const value of ['', '#form-copy=0.bad', '#form-copy=12.bad', '#form-copy=12.019abcde-0000-4000-8000-000000000000', `${hash}.extra`]) assert.equal(pendingFormCopy(value), null);
});
