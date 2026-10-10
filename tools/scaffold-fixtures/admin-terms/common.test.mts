import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAdminTerms, adminTermsOperations, type AdminTermsOperationId } from './feature.mts';
import { createTermFixture } from './fixture.mts';

const createBody = { taxonomy: 'category', locale: 'en', parent_term_id: null, translation_term_id: null,
  name: 'Fixture Term', slug: 'fixture-term', description: '', sort_order: 0 };
const listPath = '/admin/terms?taxonomy=category&locale=en';

function call(fixture: ReturnType<typeof createTermFixture>, operation: AdminTermsOperationId,
  method: string, path: string, body?: unknown, parameters = {}, tenant = fixture.tenant) {
  return handleAdminTerms(operation, new Request(`https://fixture.invalid/api/v1${path}`, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  }), tenant, parameters, fixture.runtime as never);
}

test('common: CRUD persistence, pagination and conflicts', async () => {
  const fixture = createTermFixture();
  assert.deepEqual(adminTermsOperations.map(({ operationId }) => operationId),
    ['listAdminTerms', 'createAdminTerm', 'getAdminTerm', 'updateAdminTerm', 'deleteAdminTerm']);
  const createdResponse = await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody);
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.equal(created.name, createBody.name);
  assert.equal(created.slug, createBody.slug);
  const path = `/admin/terms/${created.id}`;
  const parameters = { termId: created.id };
  const get = await call(fixture, 'getAdminTerm', 'GET', path, undefined, parameters);
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), created);
  const list = await call(fixture, 'listAdminTerms', 'GET', listPath);
  assert.equal(list.status, 200);
  const page = await list.json();
  assert.deepEqual(page.page, { limit: 50, offset: 0, total: 1 });
  assert.deepEqual(page.items, [created]);
  const update = { parent_term_id: null, name: 'Updated Fixture Term', slug: 'updated-fixture-term',
    description: '', sort_order: 0, status: 'active', revision: created.revision };
  const updatedResponse = await call(fixture, 'updateAdminTerm', 'PUT', path, update, parameters);
  assert.equal(updatedResponse.status, 200);
  const updated = await updatedResponse.json();
  assert.equal(updated.name, update.name);
  assert.equal(updated.slug, update.slug);
  assert.notEqual(updated.revision, created.revision);
  assert.equal((await call(fixture, 'updateAdminTerm', 'PUT', path, update, parameters)).status, 409);
  assert.equal((await call(fixture, 'deleteAdminTerm', 'DELETE', `${path}?revision=${created.revision}`, undefined, parameters)).status, 409);
  assert.equal((await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', { ...createBody, slug: updated.slug })).status, 409);
  const persisted = await call(fixture, 'getAdminTerm', 'GET', path, undefined, parameters);
  assert.equal(persisted.status, 200);
  assert.deepEqual(await persisted.json(), updated);
  const persistedList = await call(fixture, 'listAdminTerms', 'GET', listPath);
  assert.equal(persistedList.status, 200);
  assert.deepEqual((await persistedList.json()).items, [updated]);
  assert.equal(fixture.size(), 1);
  const removed = await call(fixture, 'deleteAdminTerm', 'DELETE', `${path}?revision=${updated.revision}`, undefined, parameters);
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), '');
  const emptyList = await call(fixture, 'listAdminTerms', 'GET', listPath);
  assert.equal(emptyList.status, 200);
  const emptyPage = await emptyList.json();
  assert.deepEqual(emptyPage.items, []);
  assert.deepEqual(emptyPage.page, { limit: 50, offset: 0, total: 0 });
  assert.equal(fixture.size(), 0);
});

test('common: malformed bodies and queries preserve the row', async () => {
  const fixture = createTermFixture();
  const seeded = await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody);
  assert.equal(seeded.status, 201);
  const created = await seeded.json();
  for (const body of [{ ...createBody, undeclared: true }, { ...createBody, slug: 'invalid slug' }]) {
    assert.equal((await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', body)).status, 400);
  }
  const malformed = new Request('https://fixture.invalid/api/v1/admin/terms', {
    method: 'POST', body: '{"taxonomy":', headers: { 'content-type': 'application/json' },
  });
  assert.equal((await handleAdminTerms('createAdminTerm', malformed, fixture.tenant, {}, fixture.runtime as never)).status, 400);
  for (const query of ['&undeclared=true', '&taxonomy=tag', '&limit=101']) {
    assert.equal((await call(fixture, 'listAdminTerms', 'GET', `${listPath}${query}`)).status, 400);
  }
  const persisted = await call(fixture, 'getAdminTerm', 'GET', `/admin/terms/${created.id}`, undefined, { termId: created.id });
  assert.equal(persisted.status, 200);
  assert.deepEqual(await persisted.json(), created);
  assert.equal(fixture.size(), 1);
});

test('common: authentication, scope and dependency recovery', async () => {
  const fixture = createTermFixture();
  fixture.options.allowed = false;
  assert.equal((await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody)).status, 403);
  assert.equal(fixture.size(), 0);
  fixture.options.allowed = true;
  assert.equal((await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody, {}, { ...fixture.tenant, network_id: '99' })).status, 403);
  assert.equal(fixture.size(), 0);
  fixture.options.authenticated = false;
  assert.equal((await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody)).status, 401);
  assert.equal(fixture.size(), 0);
  fixture.options.authenticated = true;
  fixture.options.storageFailure = true;
  const unavailable = await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody);
  assert.equal(unavailable.status, 503);
  const error = await unavailable.json();
  assert.equal(typeof error.error.code, 'string');
  assert.equal(typeof error.error.message, 'string');
  assert.doesNotMatch(JSON.stringify(error), /fixture storage unavailable|stack|SELECT|INSERT/u);
  assert.equal(fixture.size(), 0);
  fixture.options.storageFailure = false;
  const retried = await call(fixture, 'createAdminTerm', 'POST', '/admin/terms', createBody);
  assert.equal(retried.status, 201);
  const created = await retried.json();
  const persisted = await call(fixture, 'getAdminTerm', 'GET', `/admin/terms/${created.id}`, undefined, { termId: created.id });
  assert.equal(persisted.status, 200);
  assert.deepEqual(await persisted.json(), created);
  assert.equal(fixture.size(), 1);
});
