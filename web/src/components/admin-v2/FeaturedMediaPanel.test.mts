import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FeaturedMediaPanel.tsx', import.meta.url), 'utf8');

test('offers the complete definition-gated featured media workflow', () => {
  assert.match(source, /useAdminPostFeaturedMedia/u);
  assert.match(source, /useReplaceAdminPostFeaturedMedia/u);
  assert.match(source, /useDeleteAdminPostFeaturedMedia/u);
  assert.match(source, /Single image or video/u);
  assert.match(source, /Gallery/u);
  assert.match(source, /Slideshow/u);
  assert.match(source, /Add poster/u);
  assert.match(source, /Save this content as a draft before adding featured media/u);
});
