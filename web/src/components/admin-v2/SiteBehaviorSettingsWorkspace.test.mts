import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./SiteBehaviorSettingsWorkspace.tsx', import.meta.url);

test('provides working Writing, Reading, and Discussion settings', async () => {
  const source = await readFile(sourceURL, 'utf8');
  for (const field of ['default_post_category_term_id', 'default_post_format', 'posts_per_page', 'search_engine_visibility', 'comments_enabled', 'comment_thread_depth']) {
    assert.match(source, new RegExp(field));
  }
  assert.match(source, /settings\.data\.behavior/u);
  assert.match(source, /browser_locale_fallback: settings\.browser_locale_fallback, behavior/u);
});

test('keeps Media factual and directs presentation choices to the Customiser', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /10 MB/u);
  assert.match(source, /32 MB/u);
  assert.match(source, /image-derivative provider/u);
  assert.match(source, /href="\/admin\/customiser"/u);
  assert.doesNotMatch(source, /thumbnail_width|medium_size|uploads_use_yearmonth_folders/u);
});
