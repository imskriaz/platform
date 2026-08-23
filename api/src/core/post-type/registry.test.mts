import assert from 'node:assert/strict';
import test from 'node:test';
import { compilePostTypes } from './registry.ts';

test('register_post_type follows WordPress-style arguments and derives menu controls', () => {
  const [event] = compilePostTypes(
    ({ register_post_type }) => register_post_type('post', {
      labels: { name: 'Posts', singular_name: 'Post' },
      public: true,
      show_in_menu: true,
      menu_position: 10,
      menu_icon: 'dashicons-calendar',
      supports: ['title', 'editor'],
      rewrite: { slug: 'events' },
      show_in_rest: true,
    }),
    [],
  );
  assert.equal(event?.show_ui, true);
  assert.equal(event?.show_in_menu, true);
  assert.equal(event?.menu_position, 10);
  assert.equal(event?.menu_icon, 'dashicons-calendar');
  assert.equal(event?.rewrite_base, 'events');
  assert.equal(event?.rest_base, 'post');
});

test('register_post_type rejects duplicate keys across Core and package scopes', () => {
  assert.throws(() => compilePostTypes(
    ({ register_post_type }) => register_post_type('post', { public: true }),
    [{ owner: 'events', registrar: ({ register_post_type }) => register_post_type('post', { public: true }) }],
  ), /registered more than once/u);
});
