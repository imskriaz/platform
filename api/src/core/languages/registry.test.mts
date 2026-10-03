import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { LanguageArtifactStore } from '@platform/marketplace-client';
import type { LanguageManifest } from '@platform/extensions';
import { ExtensionReleaseLoadError, type InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { LanguageRegistry, LanguageCatalogUnavailableError, languageCatalogIdentity, builtInLanguageManifests, builtInLanguageRegistry, loadInstalledLanguageRelease, loadLanguageCatalog } from './registry.ts';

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
  const catalog = await loadLanguageCatalog(loaded.manifest, loaded.manifest.catalogs[0]!, loaded.catalogURLs[0]!.url);
  assert.equal(catalog.locale, 'bn');
  assert.deepEqual(catalog.messages.Dashboard, ['ড্যাশবোর্ড']);
  assert.deepEqual(catalog.messages['One reply\0{count} replies'], ['একটি উত্তর', '{count}টি উত্তর']);
});

test('rejects an installed catalog whose Gettext locale differs from the manifest', async () => {
  const source = builtInLanguageManifests.find(({ key }) => key === 'bangla')!;
  const manifest = { ...source, key: 'mismatched', locale: 'fr', pathSegment: 'fr' } as LanguageManifest;

  await assert.rejects(
    loadInstalledLanguageRelease(release(manifest), artifactsAt(fileURLToPath(new URL('../../../../languages/bangla', import.meta.url)))),
    (error: unknown) => error instanceof ExtensionReleaseLoadError && error.diagnosticCode === 'catalog.invalid',
  );
});

test('one Language release loads isolated platform and Plugin owner catalogs without a second authority', async () => {
  const registry = builtInLanguageRegistry();
  const [platform, owner] = await Promise.all([registry.catalog('bn'), registry.catalog('bn', 'text-analysis')]);
  assert.equal(platform?.text_domain, 'platform');
  assert.equal(owner?.text_domain, 'text-analysis');
  assert.deepEqual(owner?.messages.Analyze, ['বিশ্লেষণ']);
  assert.equal(owner?.messages.Dashboard, undefined);
  assert.equal(await registry.catalog('bn', 'not-installed'), undefined);
  assert.equal(await registry.catalog('en', 'text-analysis'), undefined);
});

test('missing and corrupt catalog files recover on retry; successful cold and reboot reads coalesce', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-language-recovery-'));
  try {
    const source = builtInLanguageManifests.find(({ key }) => key === 'bangla')!;
    const declaration = source.catalogs.find(({ textDomain }) => textDomain === 'text-analysis')!;
    const manifest = { ...source, catalogs: [declaration] };
    const target = path.join(directory, declaration.translationEntry);
    const urls = new Map([[languageCatalogIdentity(manifest.key, declaration.textDomain), pathToFileURL(target)]]);
    const registry = new LanguageRegistry([manifest], urls);
    await assert.rejects(registry.catalog('bn', 'text-analysis'));
    await writeFile(target, 'partial');
    await assert.rejects(registry.catalog('bn', 'text-analysis'));
    const bytes = await readFile(new URL('../../../../languages/bangla/text-analysis-bn.mo', import.meta.url));
    await writeFile(target, bytes);
    const [first, second] = await Promise.all([registry.catalog('bn', 'text-analysis'), registry.catalog('bn', 'text-analysis')]);
    assert.equal(first, second);
    assert.deepEqual(first?.messages.Analyze, ['বিশ্লেষণ']);
    assert.deepEqual(await new LanguageRegistry([manifest], urls).catalog('bn', 'text-analysis'), first);
    await assert.rejects(new LanguageRegistry([manifest]).catalog('bn', 'text-analysis'), LanguageCatalogUnavailableError);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('catalog memory admission fails without adding an unbounded waiting queue and recovers after pending reads', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-language-admission-'));
  try {
    const source = builtInLanguageManifests.find(({ key }) => key === 'bangla')!;
    const bytes = await readFile(new URL('../../../../languages/bangla/text-analysis-bn.mo', import.meta.url));
    const catalogs = Array.from({ length: 4 }, (_, index) => ({ textDomain: `owner-${index}`, templateEntry: `owner-${index}.pot`, sourceEntry: `owner-${index}-bn.po`, translationEntry: `owner-${index}-bn.mo` }));
    for (const catalog of catalogs) await writeFile(path.join(directory, catalog.translationEntry), bytes);
    const manifest = { ...source, catalogs };
    const registry = new LanguageRegistry([manifest], new Map(catalogs.map((catalog) => [languageCatalogIdentity(manifest.key, catalog.textDomain), pathToFileURL(path.join(directory, catalog.translationEntry))])));
    const pending = catalogs.slice(0, 3).map((catalog) => registry.catalog('bn', catalog.textDomain));
    await assert.rejects(registry.catalog('bn', catalogs[3]!.textDomain), LanguageCatalogUnavailableError);
    await Promise.all(pending);
    assert.equal((await registry.catalog('bn', catalogs[3]!.textDomain))?.text_domain, catalogs[3]!.textDomain);
  } finally { await rm(directory, { recursive: true, force: true }); }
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
