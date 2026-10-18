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
    readPublicPostListQuery(request('limit=100&offset=0')),
    { limit: 100, offset: 0 },
  );
  assert.deepEqual(readPublicPostListQuery(request('search=%20news%20')), { limit: 50, offset: 0, search: 'news' });
  assert.deepEqual(readPublicPostListQuery(request('category=platform-news')), { limit: 50, offset: 0, category: 'platform-news' });
  assert.deepEqual(readPublicPostListQuery(request('tag=featured')), { limit: 50, offset: 0, tag: 'featured' });
  assert.deepEqual(readPublicPostListQuery(request('author=amina')), { limit: 50, offset: 0, author: 'amina' });
});

test('rejects malformed, repeated, out-of-range, and unknown query parameters', () => {
  for (const query of [
    'limit=0',
    'limit=101',
    'limit=1.5',
    'limit=01',
    'limit=1&limit=2',
    'offset=-1',
    'offset=10001',
    'offset=9007199254740992',
    'offset=',
    'search=',
    'search=%20%20',
    `search=${'x'.repeat(121)}`,
    'category=Platform-News',
    'tag=featured&author=amina',
    'search=news&category=updates',
    'locale=bn_BD',
    'post_id=', 'post_id=0', 'post_id=01', 'post_id=-1', 'post_id=1.2',
    'post_id=9223372036854775808', 'post_id=1&post_id=2', 'post_id=1&search=news',
    'post_id=1&category=updates', 'post_id=1&tag=tag', 'post_id=1&author=amina',
  ]) {
    assert.throws(
      () => readPublicPostListQuery(request(query)),
      InvalidQueryError,
      query,
    );
  }
});

test('exact public ID selection stays bounded and preserves locale and pagination', () => {
  assert.deepEqual(readPublicPostListQuery(request('post_id=9223372036854775807&limit=1&locale=bn')), {
    limit: 1, offset: 0, locale: 'bn', post_id: '9223372036854775807',
  });
});

function request(query = ''): Request {
  return new Request(`http://www.example.localhost:3000/api/v1/posts${query ? `?${query}` : ''}`);
}
