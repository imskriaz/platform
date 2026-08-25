import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PackagesWorkspace.tsx', import.meta.url), 'utf8');

test('lists manifest dependencies with versions and effective status', () => {
  assert.match(source, /header: 'Description'/);
  assert.match(source, /Version \{item\.version \|\| 'unavailable'\}/u);
  assert.match(source, /<PackageDependencyList item=\{item\} compact/);
  assert.match(source, /dependency\.version/);
  assert.match(source, /'Active'.*'Needs activation'.*'Unavailable'/s);
  assert.match(source, /packageDependencyState\(item, dependency\.key\)/);
});

test('uses the shared selectable list with reviewed bulk lifecycle actions', () => {
  assert.match(source, /selection=\{\{/u);
  assert.match(source, /Bulk actions/u);
  assert.match(source, /function BulkStateDialog/u);
  assert.match(source, /packageSupportsBulkState/u);
  assert.match(source, /The remaining selection was kept/u);
  assert.match(source, /rowClassName=\{\(item\) => item\.effective_state === 'enabled' \? 'package-row--active'/u);
});

test('makes generic dependency co-activation explicit and refreshes the list', () => {
  assert.match(source, /await packages\.refetch\(\)/);
  assert.match(source, /dependenciesNeedingActivation\(change\.item\)/);
  assert.match(source, /will also activate/);
  assert.match(source, /Activate package and dependencies/);
  assert.doesNotMatch(source, /(?:profile|memberships).*will also activate/i);
});

test('shows actionable missing-dependency and active-dependent guidance', () => {
  assert.match(source, /Install \{formatPackageKeys\(missing\)\} before activating this package/);
  assert.match(source, /Deactivate \{formatPackageKeys\(dependents\)\} before deactivating this package/);
  assert.match(source, /title=\{action\.disabled \? packageActionBlockedReason\(item\)/);
});
