import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const chromeURL = new URL('../components/PublicSiteChrome.tsx', import.meta.url);
const contentURL = new URL('./content/page.tsx', import.meta.url);
const directoryURL = new URL('./directory/page.tsx', import.meta.url);
const homeURL = new URL('./page.tsx', import.meta.url);
const themeURL = new URL('../../../packages/theme-alumnicommons/src/theme.tsx', import.meta.url);
const blockThemeURL = new URL('../../../packages/theme-alumnicommons/src/block-theme.tsx', import.meta.url);
const extensionRegistryURL = new URL('../extensions/registry.ts', import.meta.url);

test('keeps public navigation visible and identifies the current page', async () => {
  const [source, theme] = await Promise.all([readFile(chromeURL, 'utf8'), readFile(themeURL, 'utf8')]);

  assert.match(theme, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(theme, /md:hidden/);
  assert.match(theme, /hidden md:flex/);
  assert.match(source, /theme\.navigation/);
  assert.doesNotMatch(source, /site\.surface/);
});

test('does not infer member availability from root Site identity', async () => {
  const [source, theme] = await Promise.all([readFile(homeURL, 'utf8'), readFile(themeURL, 'utf8')]);

  assert.match(theme, /\{ href: '\/directory', label: 'Members' \}/);
  assert.doesNotMatch(theme, /site\.surface/);
  assert.doesNotMatch(`${source}\n${theme}`, /designated primary site/);
});

test('uses the shared public chrome on content and directory pages', async () => {
  const [content, directory] = await Promise.all([
    readFile(contentURL, 'utf8'),
    readFile(directoryURL, 'utf8'),
  ]);

  assert.match(content, /<PublicPageChrome activePath="\/content">/);
  assert.doesNotMatch(content, /useCreatePost|Create post|Save draft/u);
  assert.match(directory, /<PublicPageChrome activePath="\/directory">/);
});

test('delegates ordinary Site structure to the compiled theme package', async () => {
  const [chrome, home, theme] = await Promise.all([
    readFile(chromeURL, 'utf8'),
    readFile(homeURL, 'utf8'),
    readFile(themeURL, 'utf8'),
  ]);
  assert.match(chrome, /<theme\.Header/);
  assert.match(chrome, /<theme\.Footer/);
  assert.match(chrome, /<SiteFormThemeProvider adapter=\{theme\.formAdapter\}/);
  assert.match(home, /<theme\.Home/);
  assert.match(theme, /data-site-theme=\{alumniCommonsThemeManifest\.key\}/);
  assert.match(theme, /formAdapter: publicFormAdapter/);
});

test('keeps public extension rendering safe during SSR and aligns block/theme keys', async () => {
  const [chrome, manifest, blockTheme, extensions] = await Promise.all([
    readFile(chromeURL, 'utf8'),
    readFile(new URL('../../../packages/theme-alumnicommons/src/manifest.ts', import.meta.url), 'utf8'),
    readFile(blockThemeURL, 'utf8'),
    readFile(extensionRegistryURL, 'utf8'),
  ]);
  assert.doesNotMatch(chrome, /window\.location\.pathname/u);
  assert.match(manifest, /DEFAULT_THEME_KEY = 'alumnicommons'/u);
  assert.match(blockTheme, /createBlockTheme\('alumnicommons'/u);
  assert.match(blockTheme, /isSafeThemeUrl/u);
  assert.match(extensions, /forms\/\$\{encodeURIComponent\(slug\)\}/u);
  assert.match(extensions, /!slug \|\| !\/\^\[a-z0-9\]/u);
});
