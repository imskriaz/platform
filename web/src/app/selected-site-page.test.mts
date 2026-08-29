import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const pageURL = new URL('./[...sitePath]/page.tsx', import.meta.url);

test('renders configured Posts and Privacy Policy Pages from the presentation authority', async () => {
  const source = await readFile(pageURL, 'utf8');
  assert.match(source, /presentation\.data\?\.posts_post/u);
  assert.match(source, /presentation\.data\?\.privacy_policy_post/u);
  assert.match(source, /presentation\.data\?\.posts_per_page \?\? 10/u);
  assert.match(source, /limit: showsPosts \? postsPerPage : 100/u);
  assert.doesNotMatch(source, /limit: showsPosts \? postsPerPage : 200/u);
  assert.match(source, /if \(!postsPage \|\| !showsPosts\) notFound\(\)/u);
});
