import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../db/migrations/00030_post_page_attributes.sql', import.meta.url), 'utf8');

test('post hierarchy has one bounded ordering authority and an indexed sibling access path', () => {
  assert.match(migration, /ADD COLUMN menu_order INTEGER NOT NULL DEFAULT 0/u);
  assert.match(migration, /CHECK \(menu_order BETWEEN 0 AND 1000000\)/u);
  assert.match(migration, /post_type, parent_post_id, menu_order, title, id/u);
});

test('post parent integrity is serialized, type-safe, locale-safe, and cycle-safe', () => {
  assert.match(migration, /pg_advisory_xact_lock/u);
  assert.match(migration, /parent\.post_type = NEW\.post_type/u);
  assert.match(migration, /parent\.locale = NEW\.locale/u);
  assert.match(migration, /post parent would create a cycle/u);
  assert.match(migration, /BEFORE INSERT OR UPDATE OF parent_post_id, post_type, locale ON post/u);
});
