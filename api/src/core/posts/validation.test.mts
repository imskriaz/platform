import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidQueryError } from '../../http/query.ts';
import { readPublicPostListQuery } from './validation.ts';

test('uses the OpenAPI defaults for a public post list', () => {
  assert.deepEqual(readPublicPostListQuery(request()), { limit: 50, offset: 0 });
});

test('accepts the bounded public post pagination contract', () => {
  assert.deepEqual(
    readPublicPostListQuery(request('limit=1&offset=10000')),
    { limit: 1, offset: 10_000 },
  );
  assert.deepEqual(
    readPublicPostListQuery(request('locale=bn-BD&limit=10')),
    { limit: 10, offset: 0, locale: 'bn-BD' },
  );
  assert.deepEqual(
    readPublicPostListQuery(request('limit=50&offset=0')),
    { limit: 50, offset: 0 },
  );
});

test('rejects malformed, repeated, out-of-range, and unknown query parameters', () => {
  for (const query of [
    'limit=0',
    'limit=51',
    'limit=1.5',
    'limit=01',
    'limit=1&limit=2',
    'offset=-1',
    'offset=10001',
    'offset=9007199254740992',
    'offset=',
    'search=post',
    'locale=bn_BD',
  ]) {
    assert.throws(
      () => readPublicPostListQuery(request(query)),
      InvalidQueryError,
      query,
    );
  }
});

function request(query = ''): Request {
  return new Request(`http://www.example.localhost:3000/api/v1/posts${query ? `?${query}` : ''}`);
}
