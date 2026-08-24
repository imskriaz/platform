import assert from 'node:assert/strict';
import { mkdir, mkdtemp, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ManagedMarketplaceArtifactStore } from './artifacts.ts';

test('startup recovery removes only aged interrupted uploads from the shared artifact root', async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'alumnicommons-package-recovery-'));
  context.after(async () => import('node:fs/promises').then(({ rm }) => rm(root, { recursive: true, force: true })));
  const release = path.join(root, 'installed', 'community-theme', `1.2.0-${'a'.repeat(64)}`);
  const object = path.join(root, 'aa', 'a'.repeat(62));
  const interruptedUpload = `${object}.upload-01234567-89ab-cdef-0123-456789abcdef`;
  await mkdir(release, { recursive: true });
  await mkdir(path.dirname(object), { recursive: true });
  for (const file of [object, interruptedUpload]) await writeFile(file, 'artifact');
  const old = new Date(Date.now() - 25 * 60 * 60_000);
  for (const target of [release, object, interruptedUpload]) {
    await utimes(target, old, old);
  }

  const store = new ManagedMarketplaceArtifactStore(root);
  await store.recoverTemporaryArtifacts();

  assert.equal(await exists(release), true);
  assert.equal(await exists(object), true);
  assert.equal(await exists(interruptedUpload), false);
});

test('managed artifact maintenance rejects a filesystem root', () => {
  assert.throws(
    () => new ManagedMarketplaceArtifactStore(path.parse(process.cwd()).root),
    /must not be a filesystem root/u,
  );
});

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}
