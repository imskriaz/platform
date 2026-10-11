import assert from 'node:assert/strict';
import test from 'node:test';
import { contentCapability, contentCollectionPath, contentSlug, termSlug } from './contentModel.ts';
import { adminTermFieldLimits, validateOperationRequest } from '@platform/api-client/validation';

test('content types retain separate routes and capability contexts', () => {
  assert.equal(contentCollectionPath('post'), '/admin/posts');
  assert.equal(contentCollectionPath('page'), '/admin/pages');
  assert.equal(contentCapability('post'), 'core.posts');
  assert.equal(contentCapability('page'), 'core.pages');
});

test('content slugs are deterministic, bounded, and URL safe', () => {
  assert.equal(contentSlug('  A Page: About Us!  '), 'a-page-about-us');
  assert.equal(contentSlug('---'), '');
  assert.equal(contentSlug('A'.repeat(300)).length, 180);
});

test('automatic Terms slugs fit their own contract for long, boundary-hyphen and Unicode names', () => {
  for (const name of ['a'.repeat(160), 'a'.repeat(119) + ' next', 'বাংলা', '😀'.repeat(160)]) {
    const slug = termSlug(name);
    assert.ok(slug.length <= adminTermFieldLimits.slug);
    assert.doesNotMatch(slug, /-$/u);
    assert.equal(termSlug(name), slug);
    validateOperationRequest('createAdminTerm', { path: {}, query: {}, body: { taxonomy: 'category', locale: 'en', name, slug } });
  }
  assert.equal(termSlug('  '), '');
  assert.equal(termSlug('বাংলা'), 'term-9ac-9be-982-9b2-9be');
  assert.equal(contentSlug('a'.repeat(160)).length, 160);
});
