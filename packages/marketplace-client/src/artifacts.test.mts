import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { destinationWonInstallRace, marketplaceManifestsEqual } from './artifacts.ts';

test('compares manifests structurally after PostgreSQL JSONB key reordering', () => {
  const first = {
    key: 'community-module', type: 'module' as const, name: 'Community', summary: 'A package.',
    version: '1.0.0', hostApi: 1, allowedScopes: ['network'] as const, dependencies: [], serverEntry: 'server.mjs',
  };
  const reordered = {
    dependencies: [], allowedScopes: ['network'] as const, serverEntry: 'server.mjs', hostApi: 1,
    version: '1.0.0', summary: 'A package.', name: 'Community', type: 'module' as const, key: 'community-module',
  };
  assert.equal(marketplaceManifestsEqual(first, reordered), true);
  assert.equal(marketplaceManifestsEqual(first, { ...reordered, version: '1.0.1' }), false);
});

test('recognizes cross-platform atomic install destination races', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marketplace-install-race-'));
  const destination = path.join(root, 'release');
  await mkdir(destination);
  try {
    for (const code of ['EEXIST', 'ENOTEMPTY', 'EPERM']) {
      assert.equal(await destinationWonInstallRace(Object.assign(new Error(code), { code }), destination), true);
    }
    assert.equal(await destinationWonInstallRace(Object.assign(new Error('denied'), { code: 'EACCES' }), destination), false);
    assert.equal(await destinationWonInstallRace(Object.assign(new Error('missing'), { code: 'EPERM' }), path.join(root, 'missing')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
