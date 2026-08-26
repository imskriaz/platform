import assert from 'node:assert/strict';
import test from 'node:test';

import { adminTermQuery } from './admin-routes.ts';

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
