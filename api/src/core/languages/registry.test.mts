import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { LanguageArtifactStore } from '@platform/marketplace-client';
import type { LanguageManifest } from '@platform/extensions';
import { ExtensionReleaseLoadError, type InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { builtInLanguageManifests, builtInLanguageRegistry, loadInstalledLanguageRelease } from './registry.ts';

test('loads the compiled Bangla catalog from its installed Language package', async () => {
  const catalog = await builtInLanguageRegistry().catalog('bn');

  assert.equal(catalog?.locale, 'bn');
  assert.equal(catalog?.plural_forms, 'nplurals=2; plural=(n != 1);');
  assert.deepEqual(catalog?.messages.Dashboard, ['ড্যাশবোর্ড']);
  assert.deepEqual(catalog?.messages['One reply\0{count} replies'], ['একটি উত্তর', '{count}টি উত্তর']);
});

test('validates an installed Marketplace Language catalog before activation', async () => {
  const manifest = builtInLanguageManifests.find(({ key }) => key === 'bangla')!;
  const loaded = await loadInstalledLanguageRelease(release(manifest), artifactsAt(
    fileURLToPath(new URL('../../../../languages/bangla', import.meta.url)),
  ));

  assert.equal(loaded.manifest.key, 'bangla');
  assert.equal(loaded.catalog.locale, 'bn');
  assert.deepEqual(loaded.catalog.messages.Dashboard, ['ড্যাশবোর্ড']);
  assert.deepEqual(loaded.catalog.messages['One reply\0{count} replies'], ['একটি উত্তর', '{count}টি উত্তর']);
});

test('rejects an installed catalog whose Gettext locale differs from the manifest', async () => {
  const source = builtInLanguageManifests.find(({ key }) => key === 'bangla')!;
  const manifest = { ...source, key: 'mismatched', locale: 'fr', pathSegment: 'fr' } as LanguageManifest;

  await assert.rejects(
    loadInstalledLanguageRelease(release(manifest), artifactsAt(fileURLToPath(new URL('../../../../languages/bangla', import.meta.url)))),
    (error: unknown) => error instanceof ExtensionReleaseLoadError && error.diagnosticCode === 'catalog.invalid',
  );
});

function release(manifest: LanguageManifest): InstalledExtensionRelease<LanguageManifest> {
  return {
    id: '1',
    family: 'language',
    key: manifest.key,
    releaseId: '1',
    version: manifest.version,
    artifactObjectKey: `aa/${'a'.repeat(62)}`,
    artifactSha256: 'a'.repeat(64),
    manifest,
    state: 'staged',
    installedByUserId: '1',
  };
}

function artifactsAt(releasePath: string): LanguageArtifactStore {
  return {
    async put() { throw new Error('not used'); },
    async read() { throw new Error('not used'); },
    async remove() { throw new Error('not used'); },
    async prepareInstallation() { return { release_path: releasePath }; },
  };
}
