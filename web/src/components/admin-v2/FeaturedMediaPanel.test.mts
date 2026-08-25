import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FeaturedMediaPanel.tsx', import.meta.url), 'utf8');

test('offers the complete definition-gated featured media workflow', () => {
  assert.match(source, /useAdminPostFeaturedMedia/u);
  assert.match(source, /useReplaceAdminPostFeaturedMedia/u);
  assert.match(source, /useDeleteAdminPostFeaturedMedia/u);
  assert.match(source, /items\.length > 1 \? 'slideshow' : 'single'/u);
  assert.match(source, /presentation_mode: presentationMode/u);
  assert.doesNotMatch(source, /featured-media-mode|Presentation|Gallery/u);
  assert.match(source, /Choose featured media/u);
  assert.match(source, /items\.length > 0 \? 'Add media' : 'Choose featured media'/u);
  assert.match(source, /kind=\{picker\?\.kind === 'asset' \? 'media' : 'image'\}/u);
  assert.doesNotMatch(source, /> Add image|> Add video|Drop an image or video here/u);
  assert.match(source, /Add poster/u);
  assert.match(source, /Save this content as a draft before adding featured media/u);
});
