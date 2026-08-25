import assert from 'node:assert/strict';
import test from 'node:test';
import type { PostTypeDefinition } from '@alumnicommons/api-client';
import {
  arrangeContentHierarchy,
  contentListFeatures,
  contentTypeLabels,
  contentListPreferenceKey,
  findPostTypeDefinition,
  parseContentListPreferences,
  serializeContentListPreferences,
} from './contentListModel.ts';

function definition(overrides: Partial<PostTypeDefinition> = {}): PostTypeDefinition {
  return {
    key: 'article',
    owner: 'test',
    labels: {
      name: 'Articles',
      singular_name: 'Article',
      add_new_item: 'Add article',
      edit_item: 'Edit article',
      view_item: 'View article',
      search_items: 'Search articles',
      not_found: 'No articles found',
    },
    capability_key: 'test.articles',
    public: true,
    hierarchical: false,
    rewrite_base: 'articles',
    editor_features: [],
    taxonomies: [],
    menu_order: 10,
    ...overrides,
  };
}

test('derives list columns and labels from the selected post type definition', () => {
  const selected = definition({
    hierarchical: true,
    editor_features: ['title', 'editor', 'excerpt', 'author', 'thumbnail', 'comments', 'page-attributes'],
    taxonomies: ['category', 'tag'],
  });

  assert.equal(findPostTypeDefinition([definition({ key: 'notice' }), selected], 'article'), selected);
  assert.deepEqual(contentListFeatures(selected), {
    hierarchical: true,
    title: true,
    editor: true,
    excerpt: true,
    pageAttributes: true,
    author: true,
    categories: true,
    tags: true,
    comments: true,
    featuredMedia: true,
  });
  assert.deepEqual(contentTypeLabels(selected, 'ignored'), {
    plural: 'Articles',
    singular: 'Article',
  });
});

test('does not infer optional columns while a definition is unavailable', () => {
  assert.deepEqual(contentListFeatures(undefined), {
    hierarchical: false,
    title: false,
    editor: false,
    excerpt: false,
    pageAttributes: false,
    author: false,
    categories: false,
    tags: false,
    comments: false,
    featuredMedia: false,
  });
  assert.deepEqual(contentTypeLabels(undefined, 'event_notice'), {
    plural: 'Event Notices',
    singular: 'Event Notice',
  });
});

test('groups visible descendants beneath parents while preserving sibling order', () => {
  const rows = arrangeContentHierarchy([
    { id: 'sibling', parent_post_id: 'root' },
    { id: 'root', parent_post_id: null },
    { id: 'grandchild', parent_post_id: 'child' },
    { id: 'child', parent_post_id: 'root' },
  ], true);

  assert.deepEqual(rows.map(({ item, depth }) => [item.id, depth]), [
    ['root', 0],
    ['sibling', 1],
    ['child', 1],
    ['grandchild', 2],
  ]);
});

test('keeps flat types flat and safely exposes cross-page parents or cyclic records', () => {
  const items = [
    { id: 'orphan', parent_post_id: 'missing' },
    { id: 'first', parent_post_id: 'second' },
    { id: 'second', parent_post_id: 'first' },
  ];

  assert.deepEqual(
    arrangeContentHierarchy(items, false).map(({ item, depth }) => [item.id, depth]),
    [['orphan', 0], ['first', 0], ['second', 0]],
  );
  assert.deepEqual(
    arrangeContentHierarchy(items, true).map(({ item, depth }) => [item.id, depth]),
    [['orphan', 1], ['first', 0], ['second', 1]],
  );
});

test('bounds and safely parses per-type Screen Options preferences', () => {
  assert.equal(contentListPreferenceKey('event.notice'), 'alumnicommons.admin.content-list.event.notice');
  assert.deepEqual(parseContentListPreferences('{broken'), { pageSize: 50, hiddenColumns: [] });
  assert.deepEqual(parseContentListPreferences(JSON.stringify({
    pageSize: 25,
    hiddenColumns: ['author', 'author', '../unsafe', 'tags'],
  })), { pageSize: 25, hiddenColumns: ['author', 'tags'] });
  assert.deepEqual(
    JSON.parse(serializeContentListPreferences(100, new Set(['date', 'bad value']))),
    { pageSize: 100, hiddenColumns: ['date'] },
  );
  assert.equal(parseContentListPreferences('{"pageSize":200}').pageSize, 200);
});
