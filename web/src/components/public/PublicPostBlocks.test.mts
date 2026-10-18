import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('renders the public revision through the active Theme using its authored source mode and shared viewport', async () => {
  const source = await readFile(new URL('./PublicPostBlocks.tsx', import.meta.url), 'utf8');
  assert.match(source, /usePublicPostBlocks\(post\.id/u);
  assert.match(source, /renderShortcodes\(post\.body_markdown, extensionRegistry/u);
  assert.match(source, /siteHref, site, surface/u);
  assert.match(source, /createInstalledBlockTheme\(theme\.blockTheme/u);
  assert.match(source, /unavailableBlockRenderer\(__\('This block is unavailable\. Its content is preserved\.'\)\)/u);
  assert.match(source, /useCustomiserFrameMode/u);
  assert.match(source, /mode: frameMode === 'preview' \? 'preview' : 'public'/u);
  assert.match(source, /blocks\.data\.content_mode === 'markdown'/u);
  assert.match(source, /post\.body_markdown/u);
  assert.match(source, /LoadingState/u);
  assert.match(source, /ErrorState/u);
  assert.match(source, /const viewport = useBlockViewport\(\)/u);
  assert.doesNotMatch(source, /matchMedia/u);
});

test('public content and selected Pages expose only source identity for the canonical editor handoff', async () => {
  const blocks = await readFile(new URL('./PublicPostBlocks.tsx', import.meta.url), 'utf8');
  assert.equal([...blocks.matchAll(/data-site-post-id=\{post\.id\}/gu)].length, 2, 'Markdown and block renderers both carry content identity.');
  assert.equal([...blocks.matchAll(/data-site-post-type=\{post\.post_type \?\? postType\}/gu)].length, 2);
  assert.match(blocks, /post\.source_site_id \?\? \(postType === 'page' \? info\.data\?\.site_id : undefined\)/u);
  const content = await readFile(new URL('./PublicPostContent.tsx', import.meta.url), 'utf8');
  assert.match(content, /data-site-post-id=\{post\.id\} data-site-post-type=\{post\.post_type\} data-site-post-site-id=\{post\.source_site_id\}/u);
  const home = await readFile(new URL('../../app/page.tsx', import.meta.url), 'utf8');
  assert.match(home, /data-site-post-id=\{presentation\.data\.homepage_post\.id\} data-site-post-type="page" data-site-post-site-id=\{info\.data\.site_id\}/u);
  const selected = await readFile(new URL('../../app/[...sitePath]/page.tsx', import.meta.url), 'utf8');
  for (const page of ['privacyPage', 'postsPage']) assert.ok(selected.includes(`data-site-post-id={${page}.id} data-site-post-type="page" data-site-post-site-id={info.data?.site_id}`));
});
