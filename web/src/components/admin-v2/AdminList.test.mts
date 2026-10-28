import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminListPagination, AdminListSearch } from './AdminList.tsx';
import { adminTermFieldLimits } from '@platform/api-client/validation';

const sourceURL = new URL('./AdminList.tsx', import.meta.url);
const stylesURL = new URL('../../app/globals.css', import.meta.url);
const mediaWorkspaceURL = new URL('./MediaWorkspace.tsx', import.meta.url);
const userWorkspacesURL = new URL('./UserWorkspaces.tsx', import.meta.url);
const sharedSelectionWorkspaceURLs = [
  new URL('./ContentWorkspace.tsx', import.meta.url),
  mediaWorkspaceURL,
  new URL('./PlatformWorkspaces.tsx', import.meta.url),
  new URL('./RolesWorkspace.tsx', import.meta.url),
  new URL('./TaxonomyWorkspace.tsx', import.meta.url),
  userWorkspacesURL,
];

test('rendered list controls respect owning native-input and pagination boundaries', () => {
  for (const [offset, capped, disabled] of [[9950, true, false], [10000, true, true], [10000, false, false]] as const) {
    const html = renderToStaticMarkup(createElement(AdminListPagination, { label: 'Categories', limit: 50, offset,
      total: 11000, onOffsetChange: () => {}, ...(capped ? { maximumOffset: adminTermFieldLimits.offset } : {}) }));
    const buttons = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gu)];
    assert.equal(buttons.length, 2);
    assert.equal(buttons[1][2], 'Next');
    assert.equal(/\bdisabled=/u.test(buttons[1][1]), disabled);
  }
  for (const maximum of [undefined, adminTermFieldLimits.search * 2]) {
    const html = renderToStaticMarkup(createElement(AdminListSearch, { label: 'Categories', value: '', onChange: () => {},
      onSearch: () => {}, ...(maximum === undefined ? {} : { maxLength: maximum }) }));
    assert.match(html, new RegExp(`maxLength="${maximum ?? 100}"`, 'u'));
  }
  const pending = renderToStaticMarkup(createElement(AdminListPagination, { label: 'Categories', limit: 100,
    offset: 100, total: 300, onOffsetChange: () => {}, disabled: true }));
  assert.equal([...pending.matchAll(/<button\b[^>]*\bdisabled=/gu)].length, 2);
});

test('keeps one shared administration list primitive contract', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const expectedExports = [
    'AdminListTable',
    'AdminListPrimaryAction',
    'AdminListPrimaryButton',
    'AdminListRowActions',
    'AdminListImage',
    'AdminListStatus',
    'AdminListMeta',
    'AdminListSearch',
    'AdminListFilters',
    'AdminListToolbar',
    'AdminListViewOptions',
    'AdminListViewProvider',
    'AdminListPagination',
    'AdminListBottomControls',
    'AdminListEmpty',
  ];

  for (const component of expectedExports) {
    assert.match(source, new RegExp(`export function ${component}\\b`));
  }

  assert.doesNotMatch(source, /export function AdminListTable(?:Head|Foot|Row)\b/);
});

test('keeps primary record actions and row actions in one shared layout contract', async () => {
  const [source, styles] = await Promise.all([
    readFile(sourceURL, 'utf8'),
    readFile(stylesURL, 'utf8'),
  ]);

  assert.match(source, /cloneElement\(children/);
  assert.match(source, /export function AdminListPrimaryButton/);
  assert.match(source, /export function AdminListPrimaryLine/);
  assert.match(source, /admin-list-primary-action/);
  assert.match(source, /admin-list-primary-content/);
  assert.match(source, /admin-list-row-actions/);
  assert.match(source, /ComponentPropsWithoutRef<'div'>/);
  assert.match(styles, /\.admin-list-primary-action\s*\{/);
  assert.match(styles, /\.admin-list-primary-line\s*\{[\s\S]*display: flex;[\s\S]*align-items: baseline/);
  assert.match(styles, /\.admin-list-primary-line \.admin-list-primary-action\s*\{[\s\S]*text-overflow: ellipsis;[\s\S]*white-space: nowrap/);
  assert.match(styles, /\.admin-list-primary-line \.admin-list-meta\s*\{[\s\S]*display: inline/);
  assert.match(styles, /\.admin-list-row-actions\s*\{[\s\S]*min-height: 20px/);
  assert.match(styles, /\.admin-list-primary-content:has\(> \.admin-list-row-actions\)[\s\S]*grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(styles, /tbody > tr:hover \.admin-list-row-actions/);
  assert.match(styles, /tbody > tr:focus-within \.admin-list-row-actions/);
  assert.match(styles, /\.admin-list-primary-action:focus-visible,[\s\S]*\.admin-list-row-actions > :is\(a, button\):focus-visible/);
  assert.match(styles, /@media \(max-width: 639px\)[\s\S]*\.admin-list-primary-action,[\s\S]*\.admin-list-row-actions > :is\(a, button\)[\s\S]*min-height: 44px/);
});

test('owns the complete data-driven collection table contract', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export type AdminListColumn<Item>/);
  assert.match(source, /export type AdminListTableProps<Item, Context = undefined>/);
  assert.match(source, /listId: string/);
  assert.match(source, /caption: React\.ReactNode/);
  assert.match(source, /items: readonly Item\[\]/);
  assert.match(source, /getRowKey: \(item: Item\) => React\.Key/);
  assert.match(source, /columns: readonly AdminListColumn<Item>\[\]/);
  assert.match(source, /rowClassName\?: string \| \(\(item: Item\) => string \| undefined\)/);
  assert.match(source, /<thead[\s\S]*\{renderHeader\(true\)\}[\s\S]*<\/thead>/);
  assert.match(source, /items\.map\(\(item\) =>/);
  assert.match(source, /variant === 'collection' && \([\s\S]*<tfoot[\s\S]*\{renderHeader\(false\)\}[\s\S]*<\/tfoot>/);
  assert.match(source, /data-primary=\{column\.primary/);
  assert.match(source, /data-selection=\{column\.selection/);
  assert.match(source, /data-label=\{column\.primary \|\| column\.selection/);
  assert.doesNotMatch(source, /LegacyAdminListTableProps/);
});

test('provides one typed column extension seam before rendering', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /filterColumns\?: \([\s\S]*context: Context \| undefined,[\s\S]*\) => readonly AdminListColumn<Item>\[\]/);
  assert.match(source, /const resolvedColumns = useMemo/);
  assert.match(source, /filterColumns \? filterColumns\(columns, context\) : columns/);
  assert.match(source, /validateColumns\(listId, resolvedColumns\)/);
  assert.match(source, /duplicate column keys/);
  assert.match(source, /exactly one primary column/);
  assert.match(source, /at most one selection column/);
});

test('provides controlled deterministic sorting without reordering a partial page locally', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export type AdminListSort/);
  assert.match(source, /sortable\?: boolean/);
  assert.match(source, /sort\?: AdminListSort/);
  assert.match(source, /onSortChange\?: \(sort: AdminListSort\) => void/);
  assert.match(source, /aria-sort=/);
  assert.match(source, /translate\('Sort by'\).*translate\(label\)/);
  assert.match(source, /const resolvedSort = sort && resolvedColumns\.some/);
  assert.doesNotMatch(source, /items\.sort\(/);
  assert.doesNotMatch(source, /\[\.\.\.items\]\.sort\(/);
});

test('shares selection, media, status, alignment, and view-specific cell contracts', async () => {
  const [source, styles] = await Promise.all([
    readFile(sourceURL, 'utf8'),
    readFile(stylesURL, 'utf8'),
  ]);

  assert.match(source, /export type AdminListSelection<Item>/);
  assert.match(source, /createSelectionColumn\(items, getRowKey, selection, __\)/);
  assert.match(source, /isDisabled\?: \(item: Item\) => boolean/);
  assert.match(source, /checked=\{indeterminate \? 'indeterminate' : checked\}/);
  assert.doesNotMatch(source, /<span className="sr-only">\{label\}<\/span>/);
  assert.match(source, /renderList\?: \(item: Item\) => React\.ReactNode/);
  assert.match(source, /headerAddon\?: React\.ReactNode/);
  assert.match(source, /includeAddons && column\.headerAddon/);
  assert.match(source, /kind\?: 'text' \| 'image' \| 'number' \| 'status' \| 'actions'/);
  assert.match(source, /export function AdminListImage/);
  assert.match(source, /onError=\{\(\) => setFailedSource\(imageSource\)\}/);
  assert.match(source, /function validImageSource/);
  assert.match(source, /!src\.startsWith\('\/\/'\)/);
  assert.match(source, /role=\{showsFallback && alt \? 'img' : undefined\}/);
  assert.match(source, /export function AdminListStatus/);
  assert.match(styles, /\.admin-list-sort-button/);
  assert.match(styles, /\.admin-list-selection-control/);
  assert.match(styles, /\.admin-list-image/);
  assert.match(styles, /\.admin-list-status\[data-tone='danger'\]/);
  assert.match(styles, /\.admin-list-primary-action \{[\s\S]*flex-direction: column;[\s\S]*align-items: flex-start;/);
});

test('keeps row selection rendering in the shared list primitive', async () => {
  const sources = await Promise.all(sharedSelectionWorkspaceURLs.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /key:\s*['"]selection['"]/);
    assert.doesNotMatch(source, /selection:\s*true/);
  }
});

test('handles shared loading rows without replacing empty-state semantics', async () => {
  const [source, styles] = await Promise.all([
    readFile(sourceURL, 'utf8'),
    readFile(stylesURL, 'utf8'),
  ]);

  assert.match(source, /loading\?: boolean/);
  assert.match(source, /loadingRowCount\?: number/);
  assert.match(source, /aria-busy=\{loading \|\| undefined\}/);
  assert.match(source, /function resolveLoadingRowCount\(value: number\)/);
  assert.match(source, /Number\.isFinite\(value\)/);
  assert.match(source, /Math\.min\(20, Math\.max\(1, Math\.trunc\(value\)\)\)/);
  assert.match(source, /Array\.from\(\{ length: skeletonRowCount \}/);
  assert.match(source, /items\.length === 0 && empty/);
  assert.match(styles, /\.admin-list-skeleton/);
  assert.match(styles, /@keyframes admin-list-skeleton/);
});

test('supports collection and spreadsheet-grid variants through the same table', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /variant\?: 'collection' \| 'grid'/);
  assert.match(source, /empty\?: React\.ReactNode/);
  assert.match(source, /data-variant=\{variant\}/);
  assert.match(source, /variant === 'grid' \? 'grid'/);
  assert.match(source, /items\.length === 0 && empty/);
  assert.match(source, /<td colSpan=\{resolvedColumns\.length\}>\{typeof empty === 'string' \? __\(empty\) : empty\}<\/td>/);
  assert.match(source, /variant === 'collection' && \([\s\S]*<tfoot/);
});

test('provides familiar Compact and Extended modes through Screen Options', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export function useAdminListView\b/);
  assert.match(source, /export function AdminListViewOptions\b/);
  assert.match(source, /<legend>\{__\('View mode'\)\}<\/legend>/);
  assert.match(source, /RadioGroup\.Root/);
  assert.match(source, /<RadioGroup\.Item value="compact" \/>\{__\('Compact view'\)\}/);
  assert.match(source, /<RadioGroup\.Item value="extended" \/>\{__\('Extended view'\)\}/);
  assert.doesNotMatch(source, /AdminListViewSwitcher/);
  assert.doesNotMatch(source, /Table2|<List/);
  assert.match(source, /extensions\?: React\.ReactNode/);
  assert.match(source, /useState<AdminListView>\('compact'\)/);
  assert.match(source, /view: enabled \? view : 'compact'/);
  assert.doesNotMatch(source, /window\.matchMedia/);
  assert.match(source, /data-view=\{activeView\}/);
});

test('renders list modes compactly and reserves spreadsheet styling for grids', async () => {
  const styles = await readFile(stylesURL, 'utf8');

  assert.match(styles, /data-view='compact'[\s\S]*data-view='extended'[\s\S]*height: 36px/);
  assert.match(styles, /admin-list-table\[data-view='grid'\] :is\(th, td\)[\s\S]*border: 1px solid var\(--border-strong\)/);
  assert.match(styles, /admin-list-table\[data-view='grid'\] :is\(th, td\)\.hidden[\s\S]*display: table-cell !important/);
  assert.match(styles, /admin-list-table\[data-view='grid'\] tbody[\s\S]*height: 36px/);
  assert.match(styles, /@media \(max-width: 767px\)[\s\S]*data-view='compact'[\s\S]*display: grid/);
  assert.match(styles, /admin-list-table\[data-view='grid'\] table[\s\S]*min-width: 760px !important/);
  assert.match(styles, /data-view='compact'[\s\S]*\.admin-list-row-actions[\s\S]*opacity: 0/);
  assert.match(styles, /\.admin-shell #admin-main\s*\{[\s\S]*max-width: none/);
  assert.match(styles, /@media \(min-width: 360px\) and \(max-width: 479px\)[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test('declares responsive labels and primary fields in the canonical column contract', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.doesNotMatch(source, /querySelectorAll\('thead th'\)/);
  assert.match(source, /data-label/);
  assert.match(source, /data-primary/);
  assert.match(source, /data-selection/);
});

test('keeps semantic table structure and reusable bottom controls', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const styles = await readFile(stylesURL, 'utf8');

  assert.match(source, /<table\b/);
  assert.match(source, /<thead\b/);
  assert.match(source, /<tfoot\b/);
  assert.match(source, /'table-auto'/);
  assert.doesNotMatch(source, /variant === 'grid' \? 'table-auto' : 'table-fixed'/);
  assert.match(source, /border-strong/);
  assert.match(styles, /data-view='compact'[\s\S]*tbody > tr:nth-child\(even\)/);
  assert.match(source, /AdminListBottomControls[\s\S]*items-start justify-between/);
});

test('keeps raw table composition private to the shared list component', async () => {
  const consumerSources = await readTSXSources([
    new URL('./', sourceURL),
    new URL('../../features/', sourceURL),
  ]);

  for (const { path, source } of consumerSources) {
    if (path.endsWith('/AdminList.tsx')) continue;
    assert.doesNotMatch(source, /<table\b/, `${path} must use AdminListTable`);
    assert.doesNotMatch(
      source,
      /AdminListTable(?:Head|Foot|Row)/,
      `${path} must not compose shared table internals`,
    );
  }
});

async function readTSXSources(directoryURLs: URL[]) {
  const sources: Array<{ path: string; source: string }> = [];

  async function visit(directoryURL: URL) {
    const entries = await readdir(directoryURL, { withFileTypes: true });
    for (const entry of entries) {
      const entryURL = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, directoryURL);
      if (entry.isDirectory()) {
        await visit(entryURL);
      } else if (entry.name.endsWith('.tsx')) {
        sources.push({ path: entryURL.pathname, source: await readFile(entryURL, 'utf8') });
      }
    }
  }

  for (const directoryURL of directoryURLs) await visit(directoryURL);
  return sources;
}

test('keeps shared list controls accessible and compact on desktop', async () => {
  const [source, styles] = await Promise.all([
    readFile(sourceURL, 'utf8'),
    readFile(stylesURL, 'utf8'),
  ]);

  assert.match(source, /role="search"/);
  assert.match(source, /sr-only" htmlFor=\{inputId\}/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /aria-label=\{`\$\{__\(label\)\} \$\{__\('pagination'\)\}`\}/);
  assert.match(source, /safeLimit = Number\.isFinite\(limit\)/);
  assert.match(source, /safeTotal = Number\.isFinite\(total\)/);
  assert.match(source, /admin-list-bottom-controls/);
  assert.match(source, /function searchInputId\(label: string\)/);
  assert.match(source, /slug \|\| 'items'/);
  assert.match(styles, /data-view='compact'[\s\S]*data-column-kind='actions'[\s\S]*grid-column: 1 \/ -1/);
  assert.match(styles, /admin-list-pagination[\s\S]*flex-wrap: wrap/);
  const search = renderToStaticMarkup(createElement(AdminListSearch, { label: 'Categories', value: '', onChange() {}, onSearch() {} }));
  assert.match(search, /rt-TextFieldRoot/u);
  assert.match(search, /rt-BaseButton/u);
  assert.doesNotMatch(search, /rounded-none|sm:h-8/u);
  assert.match(search, /<label class="sr-only" for="admin-list-search-categories">/u);
  assert.match(source, /sm:min-h-8/);
});

test('repeats bulk actions in the shared bottom control band', async () => {
  const [mediaWorkspace, userWorkspaces] = await Promise.all([
    readFile(mediaWorkspaceURL, 'utf8'),
    readFile(userWorkspacesURL, 'utf8'),
  ]);

  for (const workspace of [mediaWorkspace, userWorkspaces]) {
    assert.match(workspace, /<AdminListBottomControls/);
    assert.match(workspace, /bulk-action-top/);
    assert.match(workspace, /bulk-action-bottom/);
    assert.match(workspace, /<AdminListPagination[\s\S]*embedded/);
  }
});
