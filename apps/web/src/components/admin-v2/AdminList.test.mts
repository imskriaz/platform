import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminList.tsx', import.meta.url);

test('keeps one shared administration list primitive contract', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const expectedExports = [
    'AdminListTable',
    'AdminListTableHead',
    'AdminListTableFoot',
    'AdminListTableRow',
    'AdminListSearch',
    'AdminListToolbar',
    'AdminListPagination',
    'AdminListBottomControls',
    'AdminListEmpty',
  ];

  for (const component of expectedExports) {
    assert.match(source, new RegExp(`export function ${component}\\b`));
  }
});

test('keeps WordPress-density table structure and reusable bottom controls', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /<table\b/);
  assert.match(source, /<thead\b/);
  assert.match(source, /<tfoot\b/);
  assert.match(source, /table-fixed border-collapse text-left text-sm sm:text-\[13px\]/);
  assert.match(source, /border-strong/);
  assert.match(source, /even:bg-slate-50\/60/);
  assert.match(source, /AdminListBottomControls[\s\S]*items-start justify-between/);
});

test('keeps shared list controls accessible and compact on desktop', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /role="search"/);
  assert.match(source, /className="sr-only"/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /aria-label={`\$\{label\} pagination`}/);
  assert.match(source, /sm:h-8/);
  assert.match(source, /sm:min-h-8/);
});
