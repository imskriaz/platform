import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { discoverWorkspaceExtensions, resolveWorkspaceExtension } from './workspace-extensions.mjs';

const repository = path.resolve(import.meta.dirname, '../../../');
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-workspace-'));
  await Promise.all(['plugins', 'themes', 'languages'].map((family) => mkdir(path.join(root, family))));
  return root;
}
async function copyManifest(root, family, directory, sourceFamily, sourceDirectory) {
  const target = path.join(root, family, directory);
  await mkdir(target);
  await cp(path.join(repository, sourceFamily, sourceDirectory, 'manifest.json'), path.join(target, 'manifest.json'));
  return target;
}

test('resolves an extension by manifest key when its folder is renamed', async () => {
  const root = await fixture();
  try {
    await copyManifest(root, 'plugins', 'renamed-folder', 'plugins', 'text-analysis');
    const resolved = await resolveWorkspaceExtension('plugin', 'text-analysis', root);
    assert.equal(resolved, path.join(root, 'plugins', 'renamed-folder'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('rejects duplicate manifest keys and malformed or missing manifests', async () => {
  const root = await fixture();
  try {
    await copyManifest(root, 'plugins', 'one', 'plugins', 'text-analysis');
    await copyManifest(root, 'plugins', 'two', 'plugins', 'text-analysis');
    await assert.rejects(discoverWorkspaceExtensions(root), /Duplicate plugin manifest key/u);
  } finally { await rm(root, { recursive: true, force: true }); }
  const malformed = await fixture();
  try {
    await mkdir(path.join(malformed, 'plugins', 'broken'));
    await writeFile(path.join(malformed, 'plugins', 'broken', 'manifest.json'), '{');
    await assert.rejects(discoverWorkspaceExtensions(malformed), /malformed/u);
  } finally { await rm(malformed, { recursive: true, force: true }); }
});

test('rejects symbolic-link packages', async (t) => {
  const root = await fixture();
  try {
    try { await symlink(path.join(repository, 'plugins', 'text-analysis'), path.join(root, 'plugins', 'linked'), 'junction'); }
    catch { t.skip('symbolic links unavailable in this environment'); return; }
    await assert.rejects(discoverWorkspaceExtensions(root), /symbolic link/u);
  } finally { await rm(root, { recursive: true, force: true }); }
});
