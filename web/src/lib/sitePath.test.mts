import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSiteBasePath, sitePathHref } from './sitePath.ts';

test('adds the canonical Site path prefix to local application routes', () => {
  assert.equal(sitePathHref('/community', '/admin/posts'), '/community/admin/posts');
  assert.equal(sitePathHref('/community/', '/login?next=%2Fadmin'), '/community/login?next=%2Fadmin');
  assert.equal(sitePathHref('/community///', '/#news'), '/community/#news');
  assert.equal(sitePathHref('/', '/notifications'), '/notifications');
});

test('treats every root-relative target as an application path', () => {
  assert.equal(sitePathHref('/community', '/community'), '/community/community');
  assert.equal(sitePathHref('/admin', '/admin/posts'), '/admin/admin/posts');
});

test('preserves external, protocol-relative, and non-path navigation targets', () => {
  assert.equal(sitePathHref('/community', 'https://example.com/admin'), 'https://example.com/admin');
  assert.equal(sitePathHref('/community', '//cdn.example.com/file'), '//cdn.example.com/file');
  assert.equal(sitePathHref('/community', 'mailto:person@example.com'), 'mailto:person@example.com');
  assert.equal(sitePathHref('/community', '#content'), '#content');
  assert.equal(sitePathHref('/community', '?view=all'), '?view=all');
});

test('fails closed to root routing for malformed Site base paths', () => {
  for (const value of ['', 'community', '//community', '/community\\admin', '/community?x=1', '/community#x']) {
    assert.equal(normalizeSiteBasePath(value), '');
    assert.equal(sitePathHref(value, '/admin'), '/admin');
  }
});
