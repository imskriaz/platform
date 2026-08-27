import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationURL = new URL('../../../db/migrations/00044_site_behavior_settings.sql', import.meta.url);

test('stores supported Site behavior in typed columns with forced tenant isolation', async () => {
  const source = await readFile(migrationURL, 'utf8');
  assert.match(source, /CREATE TABLE site_behavior_settings/u);
  for (const column of [
    'time_format', 'week_starts_on', 'default_post_category_term_id', 'default_post_format',
    'posts_per_page', 'search_engine_visibility', 'comments_enabled', 'comment_thread_depth',
  ]) assert.match(source, new RegExp(`\\b${column}\\b`, 'u'));
  assert.match(source, /ALTER TABLE site_behavior_settings FORCE ROW LEVEL SECURITY/u);
  assert.match(source, /default Post Category must be an active Category/u);
  assert.match(source, /effective_site_search_engine_visibility/u);
  assert.match(source, /SECURITY DEFINER/u);
  assert.match(source, /comment_enforce_site_behavior/u);
  assert.match(source, /term_clear_unavailable_default_post_category/u);
});

test('extends the presentation authority for cover, Posts, and Privacy Policy choices', async () => {
  const source = await readFile(migrationURL, 'utf8');
  assert.match(source, /ADD COLUMN cover_asset_id BIGINT/u);
  assert.match(source, /ADD COLUMN posts_post_id BIGINT/u);
  assert.match(source, /ADD COLUMN privacy_policy_post_id BIGINT/u);
  assert.match(source, /site_presentation_distinct_home_posts/u);
  assert.match(source, /post_clear_unpublished_presentation_page/u);
  assert.match(source, /CREATE OR REPLACE FUNCTION clear_deleted_homepage/u);
});
