import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const chromeURL = new URL('../components/PublicSiteChrome.tsx', import.meta.url);
const contentURL = new URL('./content/page.tsx', import.meta.url);
const directoryURL = new URL('./directory/page.tsx', import.meta.url);

test('keeps public navigation visible and identifies the current page', async () => {
  const source = await readFile(chromeURL, 'utf8');

  assert.match(source, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(source, /md:hidden/);
  assert.match(source, /hidden md:flex/);
  assert.match(source, /News & stories/);
  assert.match(source, /Members/);
});

test('uses the shared public chrome on content and directory pages', async () => {
  const [content, directory] = await Promise.all([
    readFile(contentURL, 'utf8'),
    readFile(directoryURL, 'utf8'),
  ]);

  assert.match(content, /<PublicPageChrome activePath="\/content">/);
  assert.match(directory, /<PublicPageChrome activePath="\/directory">/);
});
