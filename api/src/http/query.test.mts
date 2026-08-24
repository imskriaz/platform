import assert from 'node:assert/strict';
import test from 'node:test';
import { assertNoQuery, InvalidQueryError, readPageQuery } from './query.ts';

test('reads canonical bounded pagination query values', () => {
  assert.deepEqual(readPageQuery(new Request('http://localhost/items'), 200), { limit: 100, offset: 0 });
  assert.deepEqual(readPageQuery(new Request('http://localhost/items?limit=25&offset=50'), 200), {
    limit: 25,
    offset: 50,
  });
});

test('rejects malformed, duplicated, unknown, and unbounded query values', () => {
  for (const query of [
    '?limit=0', '?limit=201', '?limit=01', '?limit=1.5', '?offset=-1',
    '?offset=10001', '?offset=9007199254740992', '?limit=1&limit=2', '?unknown=1',
  ]) assert.throws(
    () => readPageQuery(new Request(`http://localhost/items${query}`), 200),
    InvalidQueryError,
  );
  assert.throws(() => assertNoQuery(new Request('http://localhost/items?limit=1')), InvalidQueryError);
});
