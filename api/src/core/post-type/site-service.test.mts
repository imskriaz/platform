import assert from 'node:assert/strict';
import test from 'node:test';
import type { PutSitePostTypeInput } from '@platform/api-client';
import { InvalidSitePostTypeInputError, normalizeSitePostTypeInput } from './site-service.ts';

const input: PutSitePostTypeInput = {
  revision: null,
  active: true,
  labels: {
    name: ' Events ', singular_name: ' Event ', add_new_item: ' Add event ',
    edit_item: ' Edit event ', view_item: ' View event ', search_items: ' Search events ',
    not_found: ' No events found ',
  },
  description: ' Calendar entries ',
  public: true,
  hierarchical: false,
  rewrite_base: 'events',
  editor_features: ['title', 'editor', 'title'],
  taxonomies: ['category'],
  menu_order: 30,
  show_ui: true,
  show_in_menu: true,
  show_in_nav_menus: true,
  show_in_admin_bar: true,
  show_in_rest: true,
  rest_base: 'events',
  menu_icon: null,
  has_archive: true,
};

test('normalizes a complete Site post type and removes duplicate capabilities', () => {
  const result = normalizeSitePostTypeInput('event', input);
  assert.equal(result.labels.name, 'Events');
  assert.equal(result.description, 'Calendar entries');
  assert.deepEqual(result.editor_features, ['title', 'editor']);
});

test('rejects incomplete labels and malformed revision input', () => {
  assert.throws(() => normalizeSitePostTypeInput('event', {
    ...input,
    labels: { ...input.labels, name: '' },
  }), InvalidSitePostTypeInputError);
  assert.throws(() => normalizeSitePostTypeInput('event', {
    ...input,
    revision: 'stale',
  }), InvalidSitePostTypeInputError);
});
