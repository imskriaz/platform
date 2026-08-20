import assert from 'node:assert/strict';
import test from 'node:test';
import { userPageFromRows } from './repository.ts';

test('maps directory rows to the generated user page contract', () => {
  assert.deepEqual(userPageFromRows([{
    id: '5',
    network_id: '2',
    display_name: 'Amina Rahman',
    member_slug: 'amina',
    status: 'active',
  }], '1', { limit: 100, offset: 0 }), {
    items: [{
      id: '5',
      network_id: '2',
      display_name: 'Amina Rahman',
      member_slug: 'amina',
      role: 'user',
      status: 'active',
    }],
    page: { limit: 100, offset: 0, total: 1 },
  });
});

test('rejects missing and unsafe directory totals', () => {
  assert.throws(() => userPageFromRows([], undefined, { limit: 100, offset: 0 }));
  assert.throws(() => userPageFromRows([], '9007199254740992', { limit: 100, offset: 0 }));
});
