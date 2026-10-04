import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./NetworkSitesWorkspace.tsx', import.meta.url);
const clientURL = new URL('../../../../core/api-client/src/index.ts', import.meta.url);

test('uses the shared compact administration list for current-Network Sites', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /<AdminWorkspace/);
  assert.match(source, /<AdminListSearch/);
  assert.match(source, /<AdminListToolbar/);
  assert.match(source, /<AdminListTable/);
  assert.match(source, /AdminListColumn<PlatformSite>/);
  assert.match(source, /getRowKey=\{\(site\) => site\.id\}/);
  assert.doesNotMatch(source, /AdminListTableHead|AdminListTableFoot|AdminListTableRow/);
  assert.match(source, /<AdminListBottomControls>/);
  assert.match(source, /<AdminListPagination/);
  assert.match(source, /Site Title/);
  assert.match(source, /site\.icon_url/);
  assert.doesNotMatch(source, /Cannot delete root Site|Root Site.*Protected/);
});

test('uses secure cross-Site handoff targets and canonical Site icon resolution', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /adminSiteTarget\(site\.url, environment\.data\.site_url, '\/admin'\)/);
  assert.match(source, /siteIconTarget\(site\.url, site\.icon_url\)/);
  assert.match(source, /<img alt=""/);
  assert.doesNotMatch(source, /backgroundImage/);
});

test('provides real full add, edit, delete, error, empty, and loading states', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /useCreateNetworkSite\(\)/);
  assert.match(source, /useNetworkSettings\(\{ retry: false \}\)/);
  assert.match(source, /locale: networkSettings\.data\?\.locale/);
  assert.match(source, /timezone: networkSettings\.data\?\.timezone/);
  assert.match(source, /useUpdateNetworkSite\(\)/);
  assert.match(source, /useDeleteNetworkSite\(\)/);
  assert.match(source, /<SiteConfigurationFields/);
  assert.match(source, /showCanonicalURL=\{Boolean\(environment\.data && editingSite\.url !== environment\.data\.platform_url\)\}/);
  assert.match(source, /url_redirects: site\.url_redirects/);
  assert.match(source, /url: site\.url/);
  assert.match(source, /status=\{createInput\.status\}/);
  assert.match(source, /status=\{editInput\.status\}/);
  assert.match(source, /rootSite=\{editingSite\.primary\}/);
  assert.match(source, /Address/);
  assert.doesNotMatch(source, /access_mode|Site access/i);
  assert.doesNotMatch(source, /value="active">Active/);
  assert.match(source, /header: 'Address'/);
  assert.doesNotMatch(source, />Domain<|>Path</);
  assert.match(source, /__\('View'\)/);
  assert.doesNotMatch(source, /Make Primary/);
  assert.doesNotMatch(source, /useSetNetworkSitePrimary/);
  assert.match(source, /Add New/);
  assert.match(source, /Loading Sites/);
  assert.match(source, /No matching Sites/);
  assert.match(source, /Sites unavailable/);
});

test('keeps Site dialog headers and footers fixed around a bounded scroll body', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.equal(
    source.match(/className="flex max-h-\[calc\(100dvh-2rem\)\] min-h-0 flex-col"/g)?.length,
    2,
  );
  assert.match(source, /<DialogHeader>[\s\S]*<DialogBody className="grid grid-cols-12 gap-3\.5">[\s\S]*<DialogFooter>/);
});

test('keeps Network selection out of reusable current-Network hooks', async () => {
  const source = await readFile(clientURL, 'utf8');
  const start = source.indexOf('export function useNetworkSites');
  const end = source.indexOf('export function usePlatformUsers', start);
  const contract = source.slice(start, end);

  assert.match(contract, /\/api\/v1\/admin\/network\/sites/);
  assert.doesNotMatch(contract, /networkId/);
  assert.doesNotMatch(contract, /network_id/);
});
