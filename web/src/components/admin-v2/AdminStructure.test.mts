import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (name: string) => readFile(new URL(`./${name}`, import.meta.url), 'utf8');

test('admin structure has one shared shell, content canvas, table, menu, and tab authorities', async () => {
  const [shell, workspace, list, settingsTabs] = await Promise.all([
    read('AdminShell.tsx'),
    read('AdminWorkspace.tsx'),
    read('AdminList.tsx'),
    read('SiteSettingsTabs.tsx'),
  ]);

  assert.match(shell, /<adminTheme\.shell\.Navigation/);
  assert.match(shell, /<adminTheme\.shell\.Content/);
  assert.match(shell, /<aside/);
  assert.match(shell, /<nav/);
  assert.match(workspace, /<main id="admin-main"/);
  assert.match(workspace, /<AdminScreenMeta/);
  assert.match(workspace, /<AdminPageHeader/);
  assert.match(list, /<table/);
  assert.match(list, /AdminListActionButton/);
  assert.match(settingsTabs, /<TabsTrigger asChild/);
  assert.doesNotMatch(settingsTabs, /role="tablist"|<table\b|<select\b/u);
});

test('native admin controls share one compatibility rule while Radix controls stay authoritative', async () => {
  const css = await readFile(new URL('../../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /--admin-control-height: 36px/u);
  assert.match(css, /:where\(input, select, textarea\)[\s\S]*?admin-control-height/u);
  assert.match(css, /:not\(:where\(\.radix-themes \*\)\)/u);
  assert.match(css, /@media \(max-width: 639px\)[\s\S]*min-height: 44px/u);
});
