import assert from 'node:assert/strict';
import test from 'node:test';
import type { PostTypeDefinition } from '@platform/api-client';
import { InvalidPublishedPostError, publishedPostPermalink } from './permalink.ts';
import type { PublishedPostRecord } from './types.ts';

const publishedAt = new Date('2026-08-14T10:30:05.000Z');

test('builds a structured permalink with locale and data-driven tokens', () => {
  const post = postRecord({ locale: 'bn', primaryLocale: 'en' });
  assert.equal(
    publishedPostPermalink(
      post,
      postType(),
      '/%year%/%monthnum%/%category%/%author%/%postname%/',
      [{ language_key: 'language-bengali', name: 'Bengali', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bn' }],
    ),
    '/bn/2026/08/news/site-editor/sample-post/',
  );
});

test('supports plain links, default categories, and compiled rewrite bases', () => {
  const post = postRecord({ authorSlug: '', primaryCategorySlug: '' });
  assert.equal(publishedPostPermalink(post, postType(), '', []), '/?p=42');
  assert.equal(
    publishedPostPermalink(
      post,
      postType({ rewrite_base: 'events' }),
      '/%category%/%postname%/',
      [],
    ),
    '/events/sample-post/',
  );
  assert.equal(
    publishedPostPermalink(post, postType(), '/%category%/%author%/%postname%/', []),
    '/uncategorized/7/sample-post/',
  );
});

test('fails closed when a non-primary post locale is not active', () => {
  assert.throws(
    () => publishedPostPermalink(
      postRecord({ locale: 'bn', primaryLocale: 'en' }),
      postType(),
      '/%postname%/',
      [],
    ),
    InvalidPublishedPostError,
  );
});

function postRecord(overrides: Partial<PublishedPostRecord> = {}): PublishedPostRecord {
  return {
    id: '42',
    authorUserId: '7',
    authorSlug: 'site-editor',
    postType: 'post',
    templateKey: 'default',
    sourceSiteId: '11',
    locale: 'en',
    primaryLocale: 'en',
    title: 'Sample post',
    slug: 'sample-post',
    excerpt: '',
    bodyMarkdown: 'Body',
    categoryTermIds: ['3'],
    tagTermIds: ['8'],
    primaryCategorySlug: 'news',
    publishedAt,
    createdAt: new Date('2026-08-13T00:00:00.000Z'),
    updatedAt: new Date('2026-08-14T11:00:00.000Z'),
    ...overrides,
  };
}

function postType(overrides: Partial<PostTypeDefinition> = {}): PostTypeDefinition {
  return {
    key: 'post',
    owner: 'core',
    labels: {
      name: 'Posts',
      singular_name: 'Post',
      add_new_item: 'Add post',
      edit_item: 'Edit post',
      view_item: 'View post',
      search_items: 'Search posts',
      not_found: 'No posts found',
    },
    capability_key: 'core.posts',
    public: true,
    hierarchical: false,
    rewrite_base: '',
    editor_features: [],
    taxonomies: [],
    menu_order: 100,
    ...overrides,
  };
}
