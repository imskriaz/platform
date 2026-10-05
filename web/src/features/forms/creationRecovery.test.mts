import assert from 'node:assert/strict';
import test from 'node:test';
import { formCreationFragment, pendingFormCreation } from './creationRecovery.ts';

test('creation reload identity preserves other fragment state without storing the name', () => {
  const key = '019abcde-0000-7000-8000-000000000000';
  const hash = formCreationFragment('#other=kept&form-copy=source', key);
  assert.equal(pendingFormCreation(hash), key);
  assert.equal(formCreationFragment(hash, null), '#other=kept&form-copy=source');
  for (const invalid of ['', '#form-create=bad', '#form-create=' + key + '&form-create=' + key,
    '#form-create=019abcde-0000-4000-8000-000000000000', '#form-create=' + key + '.name']) {
    assert.equal(pendingFormCreation(invalid), null);
  }
});
