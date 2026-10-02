import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('renders the public revision through the active Theme using its authored source mode and shared viewport', async () => {
  const source = await readFile(new URL('./PublicPostBlocks.tsx', import.meta.url), 'utf8');
  assert.match(source, /usePublicPostBlocks\(post\.id/u);
  assert.match(source, /renderShortcodes\(post\.body_markdown, extensionRegistry/u);
  assert.match(source, /siteHref, site, surface/u);
  assert.match(source, /createInstalledBlockTheme\(theme\.blockTheme/u);
  assert.match(source, /mode: 'public'/u);
  assert.match(source, /blocks\.data\.content_mode === 'markdown'/u);
  assert.match(source, /post\.body_markdown/u);
  assert.match(source, /LoadingState/u);
  assert.match(source, /ErrorState/u);
  assert.match(source, /const viewport = useBlockViewport\(\)/u);
  assert.doesNotMatch(source, /matchMedia/u);
});
