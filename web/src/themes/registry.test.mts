import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import communityThemeManifest from '@platform/theme-community/manifest' with { type: 'json' };

test('the frontend registry includes and safely falls back to the compiled default theme', () => {
  return Promise.all([
    readFile(new URL('./registry.ts', import.meta.url), 'utf8'),
    readFile(new URL('./useSiteTheme.ts', import.meta.url), 'utf8'),
  ]).then(([source, hook]) => {
    assert.match(source, /communityTheme/u);
    assert.match(source, /createSiteThemeRegistry/u);
    assert.match(source, /compiledThemes\.resolve\(key\)/u);
    assert.match(source, /createDeclarativeSiteTheme/u);
    assert.match(hook, /useActiveThemeAssets/u);
    assert.match(hook, /enabled: needsAssets/u);
    assert.equal(communityThemeManifest.key, 'community');
  });
});
