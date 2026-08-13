import assert from 'node:assert/strict';
import test from 'node:test';
import { contentCapability, contentCollectionPath, contentSlug } from './contentModel.ts';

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
