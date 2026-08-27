import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const appURL = new URL('./', import.meta.url);
const homeURL = new URL('./page.tsx', import.meta.url);
const communityThemeURL = new URL('../../../themes/community/src/theme.tsx', import.meta.url);

test('public participation calls to action use an implemented route', async () => {
  const [home, theme] = await Promise.all([
    readFile(homeURL, 'utf8'),
    readFile(communityThemeURL, 'utf8'),
  ]);
  assert.doesNotMatch(home, /["']\/register["']/u);
  assert.doesNotMatch(theme, /["']\/register["']/u);
  await access(new URL('./login/page.tsx', appURL));
});
