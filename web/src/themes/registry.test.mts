import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';

test('the frontend registry includes and safely falls back to the compiled default theme', () => {
  return readFile(new URL('./registry.ts', import.meta.url), 'utf8').then((source) => {
    assert.match(source, /alumniCommonsThemePackage/u);
    assert.match(source, /createSiteThemeRegistry/u);
    assert.match(source, /compiledThemes\.resolve\(key\)/u);
    assert.match(source, /compiledThemes\.keys\(\)\.includes\(DEFAULT_THEME_KEY\)/u);
    assert.equal(DEFAULT_THEME_KEY, 'alumnicommons');
  });
});
