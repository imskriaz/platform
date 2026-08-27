import assert from 'node:assert/strict';
import test from 'node:test';

import { adminCommentQuery, adminTermQuery } from './admin-routes.ts';

test('admin comment lists omit absent optional query values', () => {
  assert.deepEqual(
    adminCommentQuery(new Request('http://localhost/admin/comments?limit=20&offset=0')),
    { limit: 20, offset: 0 },
  );
  assert.deepEqual(
    adminCommentQuery(new Request('http://localhost/admin/comments?status=pending&search=hello')),
    { status: 'pending', search: 'hello', limit: 20, offset: 0 },
  );
});

test('admin term lists accept the bounded editor page size', () => {
  assert.deepEqual(
    adminTermQuery(new Request('http://localhost/admin/terms?taxonomy=category&locale=bn&limit=100&offset=0')),
    { taxonomy: 'category', locale: 'bn', limit: 100, offset: 0 },
  );
  assert.throws(
    () => adminTermQuery(new Request('http://localhost/admin/terms?taxonomy=category&locale=bn&limit=101')),
    /query is invalid/u,
  );
});
