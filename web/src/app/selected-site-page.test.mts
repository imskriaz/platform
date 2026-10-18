import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const pageURL = new URL('./[...sitePath]/page.tsx', import.meta.url);

test('renders configured Posts and Privacy Policy Pages from the presentation authority', async () => {
  const source = await readFile(pageURL, 'utf8');
  assert.match(source, /presentation\.data\?\.posts_post/u);
  assert.match(source, /presentation\.data\?\.privacy_policy_post/u);
  assert.match(source, /presentation\.data\?\.posts_per_page \?\? 10/u);
  assert.match(source, /publicArchiveRoute\(path, presentation\.data\.archive_bases\)/u);
  assert.match(source, /limit: requestedPostId \? 1 : showsPosts \|\| archive \? postsPerPage : 100/u);
  assert.match(source, /\.\.\.\(requestedPostId \? \{ post_id: requestedPostId \} : \{\}\)/u);
  assert.match(source, /archive_context/u);
  assert.match(source, /template=\{archive\.template\}/u);
  assert.match(source, /if \(!postsPage \|\| !showsPosts\) return <NotFound/u);
});
