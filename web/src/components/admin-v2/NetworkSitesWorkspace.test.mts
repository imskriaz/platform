import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./NetworkSitesWorkspace.tsx', import.meta.url);
const clientURL = new URL('../../../../packages/api-client/src/index.ts', import.meta.url);

test('uses the shared compact administration list for current-Network Sites', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /<AdminWorkspace/);
  assert.match(source, /<AdminListSearch/);
  assert.match(source, /<AdminListToolbar/);
  assert.match(source, /<AdminListTable/);
  assert.match(source, /<AdminListTableFoot>/);
  assert.match(source, /<AdminListBottomControls>/);
  assert.match(source, /<AdminListPagination/);
  assert.match(source, /Site Title/);
  assert.match(source, /site\.icon_url/);
  assert.match(source, /— Root Site · protected/);
});

test('uses secure cross-Site handoff targets and canonical Site icon resolution', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /adminSiteTarget\(site\.url, environment\.data\.site_url, '\/admin'\)/);
  assert.match(source, /siteIconTarget\(site\.url, site\.icon_url\)/);
  assert.match(source, /<Image alt=""/);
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
  assert.match(source, /showCanonicalURL=\{false\}/);
  assert.match(source, /url: site\.url/);
  assert.match(source, /surface: site\.surface/);
  assert.match(source, /Root Site protected/);
  assert.match(source, /Cannot delete root Site/);
  assert.match(source, /disabled=\{updateSite\.isPending \|\| editingSite\.primary\}/);
  assert.match(source, /permanent root Site must remain active/);
  assert.doesNotMatch(source, /Make Primary/);
  assert.doesNotMatch(source, /useSetNetworkSitePrimary/);
  assert.match(source, /Add New/);
  assert.match(source, /Loading Sites/);
  assert.match(source, /No matching Sites/);
  assert.match(source, /Sites unavailable/);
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
