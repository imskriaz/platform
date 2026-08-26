import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./AdminEntry.tsx', import.meta.url), 'utf8');

test('connects the three independent lifecycle destinations', () => {
  assert.match(source, /destination === 'plugins'.*<PluginsWorkspace/su);
  assert.match(source, /destination === 'themes'.*<ThemesWorkspace/su);
  assert.match(source, /destination === 'languages'.*<LanguagesWorkspace/su);
});

test('distinguishes Plugin lifecycle query failures from inactive Plugins', () => {
  assert.match(source, /error: profilePlugin\.data \? null : profilePlugin\.error/u);
  assert.match(source, /error: membershipsPlugin\.data \? null : membershipsPlugin\.error/u);
  assert.match(source, /if \(error\)[\s\S]*?<ErrorState[\s\S]*?onRetry=\{onRetry\}/u);
});
