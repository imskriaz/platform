import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./PackagesWorkspace.tsx', import.meta.url), 'utf8');

test('lists manifest dependencies with versions and effective status', () => {
  assert.match(source, /header: 'Dependencies'/);
  assert.match(source, /<PackageDependencyList item=\{item\} compact/);
  assert.match(source, /dependency\.version/);
  assert.match(source, /'Active'.*'Needs activation'.*'Unavailable'/s);
  assert.match(source, /packageDependencyState\(item, dependency\.key\)/);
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
