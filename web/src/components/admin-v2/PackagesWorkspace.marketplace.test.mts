import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PackagesWorkspace.tsx', import.meta.url), 'utf8');

test('Marketplace clearly identifies independently published community packages', () => {
  assert.match(source, /Community packages are independently published\./u);
  assert.match(source, /Marketplace review does not mean AlumniCommons or an external service endorses the package\./u);
  assert.match(source, /reviewed community ZIP/u);
  assert.match(source, /Community packages run code as part of the Platform\./u);
  assert.match(source, /Modules can access the server runtime and its data\./u);
  assert.match(source, /Install only releases from a publisher you trust\./u);
});

test('Marketplace uses one accessible dialog state machine and handles failed installs', () => {
  const marketplaceDialog = source.slice(source.indexOf('function PackageMarketplaceDialog'), source.indexOf('function PackageActions'));

  assert.equal(marketplaceDialog.match(/<Dialog\b/gu)?.length, 1);
  assert.match(marketplaceDialog, /step: 'browse'/u);
  assert.match(marketplaceDialog, /step: 'confirm'/u);
  assert.match(marketplaceDialog, /confirmButtonRef\.current\?\.focus\(\)/u);
  assert.match(marketplaceDialog, /searchInputRef\.current\?\.focus\(\)/u);
  assert.match(marketplaceDialog, /try \{[\s\S]*await install\.mutateAsync[\s\S]*\} catch \{/u);
  assert.match(marketplaceDialog, /role="alert"/u);
});

test('Marketplace search has bounded offset pagination and reports the result range', () => {
  assert.match(source, /const MARKETPLACE_PAGE_SIZE = 20;/u);
  assert.match(source, /limit: MARKETPLACE_PAGE_SIZE, offset/u);
  assert.match(source, /<AdminListPagination[\s\S]*label="Marketplace packages"[\s\S]*total=\{total\}/u);
  assert.match(source, /setSearch\(searchInput\.trim\(\)\);\s*setOffset\(0\);/u);
});

test('Marketplace package types are explicit and Languages has no incompatible add action', () => {
  assert.match(source, /scopeType === 'platform' && packageType !== 'language'/u);
  assert.match(source, /role="group" aria-label="Marketplace package type"/u);
  assert.match(source, /\(\['module', 'theme'\] as const\)\.map/u);
  assert.match(source, /aria-pressed=\{type === item\}/u);
  assert.doesNotMatch(source, /setType\(type === 'module' \? 'theme' : 'module'\)/u);
});
