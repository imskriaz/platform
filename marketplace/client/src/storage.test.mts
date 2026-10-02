import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, realpath, symlink, rm, access, writeFile } from 'node:fs/promises';
import { STORAGE_ROOT_NAMES, validatedStorageRoot, validateStorageRoots, physicalStorageRoot, validatePhysicalStorageRoots } from './storage.ts';

const environment = {
  ASSET_STORAGE_ROOT: path.resolve('output/storage-root-fixture/assets'),
  EXTENSION_STORAGE_ROOT: path.resolve('output/storage-root-fixture/extensions'),
  MARKETPLACE_STORAGE_ROOT: path.resolve('output/storage-root-fixture/marketplace'),
};

test('storage configuration is absolute, independent, frozen and omits configured paths from errors', () => {
  const resolved = validateStorageRoots(environment);
  assert.deepEqual(resolved, environment);
  assert.ok(Object.isFrozen(resolved));
  for (const name of STORAGE_ROOT_NAMES) {
    for (const invalid of [undefined, '', ' ', 'relative/storage', ` ${environment[name]}`, `${environment[name]} `, `${environment[name]}\0`]) {
      assert.throws(() => validateStorageRoots({ ...environment, [name]: invalid }), (error) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes(name));
        assert.equal(error.message.includes(environment[name]), false);
        return true;
      });
    }
    assert.throws(() => validatedStorageRoot(name, path.parse(environment[name]).root), /filesystem root/u);
  }
});

test('no storage authority may equal, contain or be contained by another root', () => {
  for (const name of STORAGE_ROOT_NAMES) {
    for (const other of STORAGE_ROOT_NAMES.filter((entry) => entry !== name)) {
      for (const root of [environment[other], path.join(environment[other], 'nested'), path.join(environment[other], 'nested', '..')]) {
        assert.throws(() => validateStorageRoots({ ...environment, [name]: root }), /separate directories without nesting/u);
      }
    }
  }
  const roots = validateStorageRoots({ ...environment, EXTENSION_STORAGE_ROOT: `${environment.MARKETPLACE_STORAGE_ROOT}-extension` });
  assert.equal(roots.EXTENSION_STORAGE_ROOT, `${environment.MARKETPLACE_STORAGE_ROOT}-extension`);
});

test('Windows storage comparisons reject case aliases', { skip: process.platform !== 'win32' }, () => {
  assert.throws(() => validateStorageRoots({ ...environment, EXTENSION_STORAGE_ROOT: environment.MARKETPLACE_STORAGE_ROOT.toUpperCase() }), /separate directories/u);
});

test('physical storage validation rejects aliases, including missing children, without creating configured roots', async (context) => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'platform-storage-boundary-'));
  context.after(async () => {
    assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temporary).startsWith('platform-storage-boundary-'));
    await rm(temporary, { recursive: true, force: true });
  });
  const actualBase = await realpath(temporary);
  const configured = {
    ASSET_STORAGE_ROOT: path.join(actualBase, 'assets'),
    EXTENSION_STORAGE_ROOT: path.join(actualBase, 'extensions', 'fresh'),
    MARKETPLACE_STORAGE_ROOT: path.join(actualBase, 'marketplace'),
  };
  await mkdir(configured.MARKETPLACE_STORAGE_ROOT);
  assert.deepEqual(await validatePhysicalStorageRoots(configured), configured);
  await assert.rejects(access(configured.ASSET_STORAGE_ROOT), { code: 'ENOENT' });
  await assert.rejects(access(configured.EXTENSION_STORAGE_ROOT), { code: 'ENOENT' });
  const alias = path.join(actualBase, 'publisher-alias');
  await symlink(configured.MARKETPLACE_STORAGE_ROOT, alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const extensionRoot of [alias, path.join(alias, 'not-yet-created')]) {
    const overlapping = { ...configured, EXTENSION_STORAGE_ROOT: extensionRoot };
    assert.doesNotThrow(() => validateStorageRoots(overlapping));
    await assert.rejects(validatePhysicalStorageRoots(overlapping), /separate directories without nesting/u);
  }
  const brokenAlias = path.join(actualBase, 'broken-alias');
  await symlink(path.join(actualBase, 'missing-target'), brokenAlias, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(physicalStorageRoot('EXTENSION_STORAGE_ROOT', brokenAlias), /unavailable/u);
  const cyclicAlias = path.join(actualBase, 'cyclic-alias');
  await symlink(cyclicAlias, cyclicAlias, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(physicalStorageRoot('EXTENSION_STORAGE_ROOT', cyclicAlias), /unavailable/u);
});

test('physical startup validation rejects unavailable parent files and actual filesystem-root aliases', async (context) => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'platform-storage-root-alias-'));
  context.after(async () => {
    assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temporary).startsWith('platform-storage-root-alias-'));
    await rm(temporary, { recursive: true, force: true });
  });
  const alias = path.join(temporary, 'volume-alias');
  const file = path.join(temporary, 'ordinary-file');
  await writeFile(file, 'not a directory');
  await assert.rejects(physicalStorageRoot('EXTENSION_STORAGE_ROOT', file), /unavailable/u);
  await assert.rejects(physicalStorageRoot('EXTENSION_STORAGE_ROOT', path.join(file, 'child')), /unavailable/u);
  await symlink(path.parse(temporary).root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(physicalStorageRoot('MARKETPLACE_STORAGE_ROOT', alias), /unavailable/u);
});
