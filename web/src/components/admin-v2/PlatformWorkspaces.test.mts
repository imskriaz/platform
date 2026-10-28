import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./PlatformWorkspaces.tsx', import.meta.url);

test('creates a Network atomically with complete root Site configuration', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /type CreateNetworkInput/);
  assert.match(source, /root_site: \{ \.\.\.initialSiteConfiguration, status: 'private' \}/);
  assert.match(source, /networkConfigurationFields\.phone/);
  assert.match(source, /value=\{networkInput\.phone\}/);
  assert.match(source, /value=\{networkInput\.root_site\}/);
  assert.match(source, /status=\{networkInput\.root_site\.status\}/);
  assert.match(source, /rootSite/);
  assert.match(source, /root_site: \{ \.\.\.current\.root_site, locale: default_locale \}/);
  assert.match(source, /root_site: \{ \.\.\.current\.root_site, timezone: default_timezone \}/);
  assert.match(source, /Create a Network and its first Site/);
  assert.doesNotMatch(source, /cannot be deleted/i);
});

test('creates and edits Networks with an optional parent Network', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /parent_network_id: null/);
  assert.match(source, /type UpdateNetworkInput/);
  assert.match(source, /useUpdatePlatformNetwork\(\)/);
  assert.match(source, /<DialogTitle>Edit network<\/DialogTitle>/);
  assert.match(source, /excludeNetworkId=\{editingNetwork\.id\}/);
  assert.match(source, /eligibleParentFor: excludeNetworkId/);
  assert.match(source, /revision: network\.revision/);
  assert.match(source, /Hierarchy change/);
  assert.match(source, /No parent \(top-level\)/);
  assert.match(source, /networkConfigurationFields\.parent_network_id/);
  assert.match(source, /Parent: \$\{network\.parent_network_name\}/);
});

test('uses full generated Site configuration and protects the permanent root Site', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /type CreateSiteInput/);
  assert.match(source, /type UpdateSiteInput/);
  assert.match(source, /useDeletePlatformSite\(\)/);
  assert.match(source, /<SiteConfigurationFields/);
  assert.match(source, /showCanonicalURL=\{Boolean\(editingSite\.primary && environment\.data\?\.platform_site\)\s*\|\| Boolean\(environment\.data && editingSite\.url !== environment\.data\.platform_url\)\}/);
  assert.match(source, /!editingSite\.primary && \([\s\S]*Delete Site…/u);
  assert.match(source, /url_redirects: site\.url_redirects/);
  assert.match(source, /url: site\.url/);
  assert.match(source, /url_aliases: site\.url_aliases/);
  assert.match(source, /status=\{siteInput\.status\}/);
  assert.match(source, /status=\{editInput\.status\}/);
  assert.match(source, /rootSite=\{editingSite\.primary\}/);
  assert.match(source, /locale: network\?\.default_locale/);
  assert.match(source, /timezone: network\?\.default_timezone/);
  assert.doesNotMatch(source, /Root Site protected|root Site, so this Site cannot be deleted/);
  assert.doesNotMatch(source, /access_mode|Site access/i);
  assert.doesNotMatch(source, /Change primary Site/);
  assert.doesNotMatch(source, /useSetNetworkPrimarySite/);
  assert.match(source, /adminSiteTarget\(network\.primary_url, environment\.data\.site_url, '\/admin\/network'\)/);
  assert.match(source, /adminSiteTarget\(site\.url, environment\.data\.site_url, '\/admin'\)/);
  assert.match(source, /header: 'Address'/);
  assert.doesNotMatch(source, />Domain<|>Path</);
  assert.match(source, />\s*View\s*</);
});
