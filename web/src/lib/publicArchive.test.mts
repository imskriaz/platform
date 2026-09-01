import assert from 'node:assert/strict';
import test from 'node:test';
import { publicArchiveRoute } from './publicArchive.ts';

const bases = { category: 'topics', tag: 'labels', author: 'author', search: 'search' } as const;

test('selects Core archive queries from the effective Site route bases', () => {
  assert.deepEqual(publicArchiveRoute('topics/platform-news', bases), { template: 'category', query: { category: 'platform-news' } });
  assert.deepEqual(publicArchiveRoute('labels/featured', bases), { template: 'tag', query: { tag: 'featured' } });
  assert.deepEqual(publicArchiveRoute('author/amina', bases), { template: 'author', query: { author: 'amina' } });
  assert.deepEqual(publicArchiveRoute('search/platform performance', bases), { template: 'search', query: { search: 'platform performance' } });
});

test('rejects ambiguous, malformed, and unbounded archive paths', () => {
  for (const path of ['', 'topics', 'topics/a/b', 'topics/UPPER', 'author/a?b', `search/${'x'.repeat(121)}`]) {
    assert.equal(publicArchiveRoute(path, bases), undefined, path);
  }
});
