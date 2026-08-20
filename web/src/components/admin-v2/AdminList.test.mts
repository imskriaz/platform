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
    'AdminListFilters',
    'AdminListToolbar',
    'AdminListViewSwitcher',
    'AdminListViewProvider',
    'AdminListPagination',
    'AdminListBottomControls',
    'AdminListEmpty',
  ];

  for (const component of expectedExports) {
    assert.match(source, new RegExp(`export function ${component}\\b`));
  }
});

test('adds one extensible Table and List view contract for every admin list', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export function useAdminListView\b/);
  assert.match(source, /label="Table"/);
  assert.match(source, /label="List"/);
  assert.match(source, /aria-label={`\$\{label\} view`}/);
  assert.match(source, /aria-pressed=\{active\}/);
  assert.match(source, /title={`\$\{label\} view`}/);
  assert.doesNotMatch(source, /<span>\{label\}<\/span>/);
  assert.match(source, /extensions\?: React\.ReactNode/);
  assert.match(source, /window\.matchMedia\('\(max-width: 767px\)'\)/);
  assert.match(source, /data-view=\{activeView\}/);
});

test('derives List labels and the primary field from the canonical table headers', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /querySelectorAll\('thead th'\)/);
  assert.match(source, /data-label/);
  assert.match(source, /data-primary/);
  assert.match(source, /data-selection/);
});

test('keeps WordPress-density table structure and reusable bottom controls', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /<table\b/);
  assert.match(source, /<thead\b/);
  assert.match(source, /<tfoot\b/);
  assert.match(source, /header\.props\.children/);
  assert.match(source, /table-fixed border-collapse text-left text-sm sm:text-\[13px\]/);
  assert.match(source, /border-strong/);
  assert.match(source, /even:bg-slate-50\/60/);
  assert.match(source, /AdminListBottomControls[\s\S]*items-start justify-between/);
});

test('keeps shared list controls accessible and compact on desktop', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /role="search"/);
  assert.match(source, /sm:sr-only/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /aria-label={`\$\{label\} pagination`}/);
  assert.match(source, /sm:h-8/);
  assert.match(source, /sm:min-h-8/);
});
