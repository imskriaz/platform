import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { pageRoutePath } from './pageRoutes.ts';

test('keeps public, admin, nested object and wildcard routes distinct', async () => {
  const paths = await readdir(new URL('../app/', import.meta.url), { recursive: true });
  const routes = paths.filter((path) => path.replaceAll('\\', '/').endsWith('page.tsx')).map((path) => pageRoutePath(`./app/${path.replaceAll('\\', '/')}`));
  assert.equal(new Set(routes).size, routes.length);
  for (const required of ['', '*', 'login', 'members/:memberId', 'forms/:formId', 'admin/posts/:postId', 'admin/forms/:formId/submissions', 'admin/platform/roles/:roleKey']) assert.ok(routes.includes(required), required);
  assert.ok(routes.every((path) => !/[[\]]/u.test(path)));
});
