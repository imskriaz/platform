import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

import { adminCommentQuery, adminTermQuery } from './admin-routes.ts';

test('form replacement transports the persisted spam protection settings', async () => {
  const source = await readFile(new URL('./admin-routes.ts', import.meta.url), 'utf8');
  const begin = source.indexOf("case 'updateAdminForm':");
  const end = source.indexOf('case ', begin + 6);
  assert.match(source.slice(begin, end), /'spam_protection'/u);
});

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


test('all Post content entry points use the owning JSON bound', async () => {
  const source = await readFile(new URL('./admin-routes.ts', import.meta.url), 'utf8');
  for (const operation of ['createAdminPost', 'updateAdminPost', 'replaceAdminPostAutosave']) {
    const begin = source.indexOf(`case '${operation}':`);
    const end = source.indexOf('case ', begin + 6);
    assert.match(source.slice(begin, end), /postMutationBodyLimitBytes/u);
    assert.match(source.slice(begin, end), /assertNoQuery\(request\)/u);
    assert.match(source.slice(begin, end), /request\.signal\.throwIfAborted\(\)/u);
    assert.match(source.slice(begin, end), /postMutationBodyLimitBytes\), request\.signal/u);
  }
});
