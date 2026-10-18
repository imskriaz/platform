import assert from 'node:assert/strict';
import test from 'node:test';
import { adminTermFieldLimits, ContractValidationError, contractOperationForRequest, isContractOperation, readOperationPath, readOperationQuery, validateContractSchema, validateOperationRequest, validateOperationResponse } from './contract-validation.ts';
import { parseBlockMetadata } from '@platform/extensions/block-metadata';

const term = { id: '1', network_id: '2', inherited: false, translation_group_id: '1', parent_term_id: null,
  taxonomy: 'category', locale: 'en', name: 'Example', slug: 'example', description: '', sort_order: 0,
  status: 'active', post_count: 0, created_at: '2026-10-11T00:00:00Z', updated_at: '2026-10-11T00:00:00Z', revision: 'a'.repeat(43) };
const invalid = (kind: string) => (error: unknown) => error instanceof ContractValidationError && error.kind === kind;

test('compiled metadata schema and Core parser agree on Unicode names, complete booleans and strict keys', () => {
  for (const value of [{}, { name: 'বাংলা 🙂' }, { name: '🙂'.repeat(80) }, { lock: { move: false, remove: true } },
    { visibility: { mobile: false, tablet: true, desktop: true } }]) {
    validateContractSchema('BlockMetadata', value); assert.deepEqual(parseBlockMetadata(value), value);
  }
  for (const value of [undefined, null, [], { name: '' }, { name: ' padded' }, { name: 'padded\u00a0' }, { name: '\u0001' },
    { name: '\u007f' }, { name: '\ud800' }, { name: '\udfff' }, { name: 'a\nb' }, { name: '🙂'.repeat(81) }, { private: true }, { lock: { move: false } },
    { lock: { move: false, remove: true, other: true } }, { visibility: { mobile: true, tablet: true } },
    { visibility: { mobile: true, tablet: false, desktop: 0 } }]) {
    assert.throws(() => validateContractSchema('BlockMetadata', value)); assert.throws(() => parseBlockMetadata(value));
  }
});

test('Terms authoring bounds accept whole Unicode code points and reject one extra before dispatch', () => {
  assert.equal(Object.isFrozen(adminTermFieldLimits), true);
  const body = { taxonomy: 'category', locale: 'en', name: '😀'.repeat(adminTermFieldLimits.name),
    slug: 's'.repeat(adminTermFieldLimits.slug), description: '😀'.repeat(adminTermFieldLimits.description) };
  validateOperationRequest('createAdminTerm', { path: {}, query: {}, body });
  validateOperationRequest('updateAdminTerm', { path: { termId: term.id }, query: {},
    body: { name: body.name, slug: body.slug, description: body.description, status: 'active', sort_order: 0, revision: term.revision } });
  for (const field of ['name', 'slug', 'description'] as const) {
    assert.throws(() => validateOperationRequest('createAdminTerm', { path: {}, query: {},
      body: { ...body, [field]: body[field] + (field === 'slug' ? 's' : '😀') } }), invalid('request'));
  }
  const query = { taxonomy: 'category', locale: 'en', search: '😀'.repeat(adminTermFieldLimits.search),
    limit: 100, offset: adminTermFieldLimits.offset };
  validateOperationRequest('listAdminTerms', { path: {}, query });
  assert.throws(() => validateOperationRequest('listAdminTerms', { path: {}, query: { ...query, search: query.search + '😀' } }), invalid('request'));
  assert.throws(() => validateOperationRequest('listAdminTerms', { path: {}, query: { ...query, offset: query.offset + 1 } }), invalid('request'));
});

test('compiled family validates complete CRUD, canonical query defaults and nullable IDs without mutating bodies', () => {
  const query = readOperationQuery('listAdminTerms', new URLSearchParams('taxonomy=category&locale=en&limit=100'));
  assert.deepEqual(query, { taxonomy: 'category', locale: 'en', limit: 100, offset: 0 });
  validateOperationRequest('listAdminTerms', { path: {}, query });
  validateOperationResponse('listAdminTerms', 200, { items: [term], page: { limit: 100, offset: 0, total: 1 } });
  const body = Object.freeze({ taxonomy: 'category', locale: 'en', name: 'Example', slug: 'example', parent_term_id: null });
  validateOperationRequest('createAdminTerm', { path: {}, query: {}, body });
  assert.equal(Object.hasOwn(body, 'description'), false);
  validateOperationResponse('createAdminTerm', 201, term);
  validateOperationRequest('getAdminTerm', { path: { termId: '1' }, query: {} });
  validateOperationResponse('getAdminTerm', 200, term);
  validateOperationRequest('updateAdminTerm', { path: { termId: '1' }, query: {}, body: { name: 'Edited', slug: 'edited', description: '', sort_order: 1, status: 'active', parent_term_id: null, revision: term.revision } });
  validateOperationResponse('updateAdminTerm', 200, term);
  validateOperationRequest('deleteAdminTerm', { path: { termId: '1' }, query: { revision: term.revision } });
  validateOperationResponse('deleteAdminTerm', 204, undefined);
});

test('malformed, unknown, duplicate and stale contract shapes fail closed with bounded safe diagnostics', () => {
  for (const query of ['taxonomy=category&locale=en&limit=01', 'taxonomy=tag&locale=en&limit=1&limit=2', 'taxonomy=tag&locale=en&foreign=2', '__proto__=x']) {
    assert.throws(() => readOperationQuery('listAdminTerms', new URLSearchParams(query)), invalid('request'));
  }
  for (const body of [undefined, [], { taxonomy: 'category', locale: 'en', name: 'Example', slug: 'example', sort_order: '0' }, { taxonomy: 'tag', locale: 'en', name: 'Example', slug: 'example', network_id: 'secret' }]) {
    assert.throws(() => validateOperationRequest('createAdminTerm', { path: {}, query: {}, ...(body === undefined ? {} : { body }) }), invalid('request'));
  }
  for (const payload of [{ ...term, private_password: 'sensitive' }, { ...term, updated_at: 'not-a-date' }, { ...term, post_count: '0' }, { ...term, revision: 'stale' }]) {
    assert.throws(() => validateOperationResponse('getAdminTerm', 200, payload), invalid('response'));
  }
  validateOperationResponse('updateAdminTerm', 409, { error: { code: 'conflict', message: 'Refresh and retry.' } });
  for (const error of [{ code: 'UPPERCASE', message: 'Safe' }, { code: 'conflict', message: 'a'.repeat(501) }, { code: '', message: 'Safe' }]) assert.throws(() => validateOperationResponse('updateAdminTerm', 409, { error }), invalid('response'));
  assert.throws(() => validateOperationResponse('updateAdminTerm', 409, { error: { code: 'conflict', message: 'Safe', query: 'secret' } }), invalid('response'));
  assert.throws(() => validateOperationResponse('getAdminTerm', 201, term), invalid('response'));
  assert.throws(() => validateOperationResponse('deleteAdminTerm', 204, term), invalid('response'));
  for (const termId of ['0', '1'.repeat(20)]) assert.throws(() => validateOperationRequest('getAdminTerm', { path: { termId }, query: {} }), invalid('request'));
  assert.throws(() => validateOperationRequest('createAdminTerm', { path: {}, query: {}, body: { taxonomy: 'category', locale: 'en', name: 'News', slug: 'news', parent_term_id: '1'.repeat(20) } }), invalid('request'));
  assert.throws(() => validateOperationResponse('getAdminTerm', 200, { ...term, translation_group_id: '1'.repeat(20) }), invalid('response'));
});

test('deep/cyclic/oversize payloads and cancellation are bounded; concurrent validators never retain payload data', async () => {
  const cyclic: Record<string, unknown> = {}; cyclic.child = cyclic;
  assert.throws(() => validateOperationResponse('getAdminTerm', 200, cyclic), invalid('response'));
  const sparse = new Array(1_000_000_000);
  assert.throws(() => validateOperationResponse('listAdminTerms', 200, { items: sparse, page: { limit: 50, offset: 0, total: 0 } }),
    (error: unknown) => error instanceof ContractValidationError && error.keyword === 'resource_limit');
  assert.throws(() => validateOperationResponse('getAdminTerm', 200, { ...term, name: 'a'.repeat(8 * 1024 * 1024) }), invalid('response'));
  const controller = new AbortController(); controller.abort();
  assert.throws(() => validateOperationRequest('getAdminTerm', { path: { termId: '1' }, query: {} }, controller.signal), /abort/i);
  await Promise.all(Array.from({ length: 30 }, (_, index) => Promise.resolve().then(() => {
    if (index % 2) validateOperationResponse('getAdminTerm', 200, term);
    else assert.throws(() => validateOperationResponse('getAdminTerm', 200, { ...term, private: index }), invalid('response'));
  })));
});

test('operation lookup preserves other JSON/binary/streaming routes and decodes family path IDs', () => {
  assert.equal(isContractOperation('createAdminTerm'), true);
  assert.equal(isContractOperation('constructor'), false);
  assert.equal(isContractOperation('__proto__'), false);
  assert.equal(isContractOperation('getApiInfo'), false);
  assert.equal(contractOperationForRequest('/api/v1/admin/terms/1?revision=x', 'delete'), 'deleteAdminTerm');
  assert.equal(contractOperationForRequest('/admin/terms', 'GET'), 'listAdminTerms');
  assert.equal(contractOperationForRequest('/api/v1/admin/terms/1/content', 'GET'), undefined);
  assert.equal(contractOperationForRequest('/api/v1/forms/1/attachments/2/content', 'GET'), undefined);
  assert.deepEqual(readOperationPath('getAdminTerm', '/api/v1/admin/terms/%31'), { termId: '1' });
  assert.throws(() => readOperationPath('getAdminTerm', '/api/v1/admin/terms/%FF'), invalid('request'));
});
