import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAdminTerms, adminTermsOperations } from './feature.mts';
import { createTermFixture } from './fixture.mts';
import { platformModule } from './.platform-tool.mjs';

const { createRequestLifetime } = await platformModule('api/src/core/platform/request-lifetime.ts');

const createBody = { taxonomy: 'category', locale: 'en', parent_term_id: null, translation_term_id: null,
  name: 'Fixture Term', slug: 'fixture-term', description: '', sort_order: 0 };

test('canonical AdminTerms CRUD performs save/reload and enforces malformed, stale and duplicate behavior', async () => {
  const fixture = createTermFixture();
  const call = (operation: string, method: string, path: string, body?: unknown, parameters = {}) => handleAdminTerms(operation as never,
    new Request(`https://fixture.invalid/api/v1${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) }),
    fixture.tenant as never, parameters, fixture.runtime as never);
  assert.equal(adminTermsOperations.length, 5);
  const createdResponse = await call('createAdminTerm', 'POST', '/admin/terms', createBody);
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  const parameters = { termId: created.id };
  const get = await call('getAdminTerm', 'GET', `/admin/terms/${created.id}`, undefined, parameters);
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), created);
  const list = await call('listAdminTerms', 'GET', '/admin/terms?taxonomy=category&locale=en');
  assert.equal(list.status, 200);
  assert.equal((await list.json()).items[0].id, created.id);
  assert.equal((await call('listAdminTerms', 'GET', '/admin/terms?taxonomy=category&taxonomy=tag')).status, 400);
  assert.equal((await call('getAdminTerm', 'GET', '/admin/terms/999999', undefined, { termId: '999999' })).status, 404);
  const update = { parent_term_id: null, name: 'Updated Fixture Term', slug: 'updated-fixture-term', description: '', sort_order: 0, status: 'active', revision: created.revision };
  const updatedResponse = await call('updateAdminTerm', 'PUT', `/admin/terms/${created.id}`, update, parameters);
  assert.equal(updatedResponse.status, 200);
  const updated = await updatedResponse.json();
  assert.equal(updated.name, update.name);
  assert.notEqual(updated.revision, created.revision);
  assert.equal((await call('updateAdminTerm', 'PUT', `/admin/terms/${created.id}`, update, parameters)).status, 409);
  assert.equal((await call('createAdminTerm', 'POST', '/admin/terms', { ...createBody, name: null })).status, 400);
  assert.equal((await call('createAdminTerm', 'POST', '/admin/terms', { ...createBody, undeclared: true })).status, 400);
  assert.equal((await call('createAdminTerm', 'POST', '/admin/terms', { ...createBody, slug: update.slug })).status, 409);
  assert.equal((await call('deleteAdminTerm', 'DELETE', `/admin/terms/${created.id}?revision=${updated.revision}`, undefined, parameters)).status, 204);
  assert.equal(fixture.size(), 0);
});

test('authenticated policy denial, foreign scope, missing session and storage failure preserve state', async () => {
  const fixture = createTermFixture();
  const create = (tenant = fixture.tenant) => handleAdminTerms('createAdminTerm', new Request('https://fixture.invalid/api/v1/admin/terms',
    { method: 'POST', body: JSON.stringify(createBody), headers: { 'content-type': 'application/json' } }), tenant as never, {}, fixture.runtime as never);
  fixture.options.allowed = false;
  assert.equal((await create()).status, 403);
  assert.equal(fixture.contexts.length, 0);
  fixture.options.allowed = true;
  assert.equal((await create({ ...fixture.tenant, network_id: '99' })).status, 403);
  fixture.options.authenticated = false;
  assert.equal((await create()).status, 401);
  fixture.options.authenticated = true;
  fixture.options.storageFailure = true;
  const unavailable = await create();
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(JSON.stringify(await unavailable.json()), /fixture storage unavailable/u);
  assert.equal(fixture.size(), 0);
  fixture.options.storageFailure = false;
  assert.equal((await create()).status, 201);
  assert.ok(fixture.contexts.every((context) => context.networkId === fixture.tenant.network_id && context.siteId === fixture.tenant.site_id && context.userId === '43'));
});

test('cancellation and expired request lifetimes refuse effects and leave the next request usable', async () => {
  const fixture = createTermFixture();
  const controller = new AbortController();
  controller.abort(new DOMException('Cancelled', 'AbortError'));
  const cancelled = new Request('https://fixture.invalid/api/v1/admin/terms', {
    method: 'POST', body: JSON.stringify(createBody), headers: { 'content-type': 'application/json' }, signal: controller.signal,
  });
  assert.equal((await handleAdminTerms('createAdminTerm', cancelled, fixture.tenant as never, {}, fixture.runtime as never)).status, 503);
  assert.equal(fixture.size(), 0);
  const request = new Request('https://fixture.invalid/api/v1/admin/terms', {
    method: 'POST', body: JSON.stringify(createBody), headers: { 'content-type': 'application/json' },
  });
  const lifetime = createRequestLifetime(request);
  try {
    lifetime.expireAt(Date.now() - 1);
    assert.equal((await handleAdminTerms('createAdminTerm', request, fixture.tenant as never, {}, fixture.runtime as never, lifetime)).status, 503);
    assert.equal(fixture.size(), 0);
  } finally { lifetime.close(); }
  assert.equal((await handleAdminTerms('createAdminTerm', request, fixture.tenant as never, {}, fixture.runtime as never)).status, 201);
});
