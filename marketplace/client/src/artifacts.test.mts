import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, readdir, access, mkdir } from 'node:fs/promises';
import { promises as fsPromises } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FilePluginArtifactStore, FileLanguageArtifactStore, FileThemeArtifactStore, inspectPluginArchive, inspectLanguageArchive, inspectThemeArchive, marketplaceArtifactPath, readArtifactFile } from './artifacts.ts';
import { MarketplaceArtifactError } from './errors.ts';
import { createArchiveExtractionBudget, ArchiveExtractionLimitError } from './extraction-budget.ts';
import type { LanguageManifest, ThemeManifest } from './types.ts';
import { fileURLToPath } from 'node:url';

test('real Plugin artifacts accept JSON-transported manifests and reject changed or invalid declarations', async () => {
  const parent = path.resolve(tmpdir());
  const root = await mkdtemp(path.join(parent, 'platform-plugin-json-'));
  assert.equal(path.dirname(path.resolve(root)), parent);
  const { buildPluginReleaseArtifact } = await import('../../../core/extensions/scripts/build-plugin-marketplace.mjs');
  try {
    const artifact = await buildPluginReleaseArtifact({ packageRoot: fileURLToPath(new URL('../../../plugins/text-analysis', import.meta.url)), outputPath: path.join(root, 'plugin.zip') });
    const content = await readFile(artifact.outputPath);
    const manifest = await inspectPluginArchive(content);
    const transported = JSON.parse(JSON.stringify(manifest)) as typeof manifest;
    const before = structuredClone(transported);
    const store = new FilePluginArtifactStore(path.join(root, 'storage'));
    const stored = await store.put(content);
    const candidate = { release_id: '1', plugin_id: '1', plugin_key: manifest.key, version: manifest.version,
      artifact_object_key: stored.object_key, artifact_sha256: stored.sha256, manifest: transported };
    const installed = await store.prepareInstallation(candidate);
    assert.deepEqual(await store.prepareInstallation(candidate), installed);
    assert.deepEqual(transported, before, 'Canonical comparison cannot rewrite signed transport data');
    const changed = JSON.parse(JSON.stringify(transported));
    changed.blocks!.definitions[0].templates.main = '<p>{{ content.text }}</p>';
    await assert.rejects(store.prepareInstallation({ ...candidate, manifest: changed }), /manifest validation failed/u);
    await assert.rejects(store.prepareInstallation({ ...candidate, manifest: { ...transported, version: '2.0.0' } }), /manifest validation failed/u);
    await assert.rejects(store.prepareInstallation({ ...candidate, manifest: { ...transported, serverEntry: '../unsafe' } as unknown as typeof manifest }), MarketplaceArtifactError);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('bounded owning-handle reads reject oversized metadata before allocation and detect truncation or growth', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-bounded-artifact-'));
  const target = path.join(root, 'object');
  const originalOpen = fsPromises.open;
  try {
    await writeFile(target, 'abc'); assert.equal((await readArtifactFile(target, 3)).toString(), 'abc');
    await assert.rejects(readArtifactFile(target, 2), MarketplaceArtifactError);
    await writeFile(target, ''); await assert.rejects(readArtifactFile(target, 3), MarketplaceArtifactError);
    assert.equal((await readArtifactFile(target, 3, path.dirname(target), true)).byteLength, 0, 'validated assets may explicitly admit empty text');
    const elsewhere = path.join(root, 'elsewhere');
    await mkdir(elsewhere);
    await writeFile(path.join(elsewhere, 'entry'), 'abc');
    const alias = path.join(root, 'alias');
    await fsPromises.symlink(elsewhere, alias, 'junction');
    try { await assert.rejects(readArtifactFile(path.join(alias, 'entry'), 3, root), MarketplaceArtifactError); }
    finally { await fsPromises.rm(alias, { force: true }); }
    for (const mode of ['short', 'truncated', 'grown'] as const) {
      await writeFile(target, 'abc'); let closes = 0;
      fsPromises.open = async (...args: Parameters<typeof originalOpen>) => {
        const file = await originalOpen(...args);
        return new Proxy(file, { get(handle, property) {
          if (property === 'close') return async () => { closes += 1; await handle.close(); };
          if (property === 'read') return async (buffer: Buffer, offset: number, length: number, position: number) => {
            if (mode === 'truncated') return { bytesRead: 0, buffer };
            if (mode === 'grown' && position === 3) { buffer[offset] = 1; return { bytesRead: 1, buffer }; }
            return handle.read(buffer, offset, Math.min(length, 1), position);
          };
          const value = Reflect.get(handle, property); return typeof value === 'function' ? value.bind(handle) : value;
        } });
      };
      if (mode === 'short') assert.equal((await readArtifactFile(target, 3)).toString(), 'abc');
      else await assert.rejects(readArtifactFile(target, 3), MarketplaceArtifactError);
      assert.equal(closes, 1);
    }
  } finally { fsPromises.open = originalOpen; await rm(root, { recursive: true, force: true }); }
});

test('managed archive storage reserves physical work, preserves replay at capacity and refuses unfenced deletion', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-managed-artifact-'));
  let fail = false; const reservations: number[] = []; let pins = 0;
  const store = new FileThemeArtifactStore(root, {
    withPin: async (operation) => { pins += 1; try { return await operation(); } finally { pins -= 1; } },
    withReservation: async (bytes, _entries, operation) => { if (fail) throw new Error('quota full'); reservations.push(bytes); return operation(() => {}); },
  });
  try {
    const content = zip([['manifest.json', JSON.stringify(themeManifest())], ...themeArchiveEntries().map(([name, value]) => [name.replace(/^sample\//u, ''), value] as const)]);
    const artifact = await store.put(content); assert.equal(reservations.length, 1); assert.equal(reservations[0], content.length * 2);
    fail = true; assert.equal((await store.put(content)).created, false, 'verified replay performs no new physical reservation');
    assert.throws(() => store.remove(artifact.object_key), /reference-safe/u);
    assert.equal(pins, 0); fail = false;
    const candidate = { release_id: '1', theme_id: '1', theme_key: 'sample', version: '1.0.0', artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest: themeManifest() };
    await store.prepareInstallation(candidate); assert.equal(reservations.length, 2);
    fail = true; await store.prepareInstallation(candidate); assert.equal(reservations.length, 2);
    assert.equal(pins, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('artifact paths are content-addressed and confined to storage', () => {
  assert.match(marketplaceArtifactPath('/tmp/marketplace', `${'a'.repeat(2)}/${'b'.repeat(62)}`), /marketplace/u);
  assert.throws(() => marketplaceArtifactPath('/tmp/marketplace', '../outside'), /invalid/u);
});

test('validated ZIP totals reserve an exact expanded limit before any extraction and do not double-charge a retry', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-expanded-budget-'));
  try {
    const manifest = themeManifest();
    const entries = [['sample/manifest.json', JSON.stringify(manifest)], ...themeArchiveEntries()] as const;
    const expanded = entries.reduce((sum, [, value]) => sum + Buffer.byteLength(value), 0);
    const store = new FileThemeArtifactStore(root);
    const artifact = await store.put(zip(entries));
    const candidate = { release_id: '1', theme_id: '1', theme_key: manifest.key, version: manifest.version,
      artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest };
    await assert.rejects(store.prepareInstallation(candidate, createArchiveExtractionBudget(expanded - 1)), ArchiveExtractionLimitError);
    await assert.rejects(access(path.join(root, 'installed')), { code: 'ENOENT' });
    const budget = createArchiveExtractionBudget(expanded);
    const prepared = await store.prepareInstallation(candidate, budget);
    assert.deepEqual(await store.prepareInstallation(candidate, budget), prepared);
    assert.ok((await readdir(prepared.release_path)).includes('manifest.json'));
    await assert.rejects(store.prepareInstallation({ ...candidate, theme_key: '../outside' }, createArchiveExtractionBudget(expanded)), /identity validation/u);
    await assert.rejects(store.prepareInstallation({ ...candidate, version: '2.0.0' }, createArchiveExtractionBudget(expanded)), /identity validation/u);
  } finally {
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('platform-expanded-budget-'));
    await rm(root, { recursive: true, force: true });
  }
});

test('one expanded budget covers distinct extracted releases without modifying a previously prepared release', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-expanded-plan-'));
  try {
    const store = new FileThemeArtifactStore(root);
    const makeCandidate = async (version: string, id: string) => {
      const manifest = { ...themeManifest(), version };
      const entries = [['sample/manifest.json', JSON.stringify(manifest)], ...themeArchiveEntries()] as const;
      const artifact = await store.put(zip(entries));
      return { candidate: { release_id: id, theme_id: '1', theme_key: manifest.key, version,
        artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest },
        expanded: entries.reduce((sum, [, value]) => sum + Buffer.byteLength(value), 0) };
    };
    const first = await makeCandidate('1.0.0', '1');
    const next = await makeCandidate('1.1.0', '2');
    const budget = createArchiveExtractionBudget(first.expanded + next.expanded - 1);
    const prepared = await store.prepareInstallation(first.candidate, budget);
    const marker = await readFile(path.join(prepared.release_path, '.extension-install.json'));
    await assert.rejects(store.prepareInstallation(next.candidate, budget), ArchiveExtractionLimitError);
    assert.deepEqual(await readFile(path.join(prepared.release_path, '.extension-install.json')), marker);
    assert.equal((await readdir(path.dirname(prepared.release_path))).length, 1);
    await store.prepareInstallation(next.candidate, createArchiveExtractionBudget(next.expanded));
  } finally {
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('platform-expanded-plan-'));
    await rm(root, { recursive: true, force: true });
  }
});

test('a partial destination rejects without repeated extraction and preserves the conflicting bytes', { timeout: 10_000 }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-extraction-conflict-'));
  try {
    const manifest = themeManifest();
    const store = new FileThemeArtifactStore(root);
    const artifact = await store.put(zip([['sample/manifest.json', JSON.stringify(manifest)], ...themeArchiveEntries()]));
    const releases = path.join(root, 'installed', 'themes', manifest.key);
    const destination = path.join(releases, `${manifest.version}-${artifact.sha256}`);
    await mkdir(destination, { recursive: true });
    await writeFile(path.join(destination, 'unexpected.txt'), 'preserve');
    await assert.rejects(store.prepareInstallation({ release_id: '1', theme_id: '1', theme_key: manifest.key, version: manifest.version,
      artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest }), MarketplaceArtifactError);
    assert.deepEqual(await readdir(releases), [path.basename(destination)]);
    assert.equal(await readFile(path.join(destination, 'unexpected.txt'), 'utf8'), 'preserve');
  } finally {
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('platform-extraction-conflict-'));
    await rm(root, { recursive: true, force: true });
  }
});

test('archive files handle short I/O, reject stalled/failed writes and close every owned handle', { timeout: 15_000 }, async () => {
  for (const mode of ['short', 'zero', 'failure'] as const) {
    const root = await mkdtemp(path.join(tmpdir(), 'platform-archive-io-'));
    const originalOpen = fsPromises.open;
    let opened = 0; let closed = 0; let writes = 0;
    try {
      const manifest = themeManifest(); const store = new FileThemeArtifactStore(root);
      const artifact = await store.put(zip([['sample/manifest.json', JSON.stringify(manifest)], ...themeArchiveEntries()]));
      fsPromises.open = (async (...args: Parameters<typeof originalOpen>) => {
        const file = await originalOpen(...args); opened += 1;
        return new Proxy(file, { get(target, property) {
          if (property === 'close') return async () => { await target.close(); closed += 1; };
          if (property === 'write') return async (buffer: Uint8Array, offset: number, length: number, position: number | null) => {
            writes += 1;
            if (mode === 'zero') return { bytesWritten: 0, buffer };
            if (mode === 'failure' && writes === 2) throw Object.assign(new Error('Controlled disk failure'), { code: 'ENOSPC' });
            return target.write(buffer, offset, Math.min(length, 17), position);
          };
          if (property === 'read') return (buffer: Uint8Array, offset: number, length: number, position: number | null) => target.read(buffer, offset, Math.min(length, 19), position);
          const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value;
        } });
      }) as typeof originalOpen;
      const candidate = { release_id: '1', theme_id: '1', theme_key: manifest.key, version: manifest.version,
        artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest };
      if (mode === 'short') {
        const installed = await store.prepareInstallation(candidate); assert.ok(writes > 1);
        await store.prepareInstallation(candidate);
        assert.ok((await readdir(installed.release_path)).includes('manifest.json'));
      } else {
        await assert.rejects(store.prepareInstallation(candidate), mode === 'zero' ? /did not make progress/u : { code: 'ENOSPC' });
        assert.deepEqual(await readdir(path.join(root, 'installed', 'themes', manifest.key)), []);
      }
      assert.ok(opened > 0); assert.equal(closed, opened);
    } finally {
      fsPromises.open = originalOpen;
      assert.equal(path.dirname(root), path.resolve(tmpdir())); assert.ok(path.basename(root).startsWith('platform-archive-io-'));
      await rm(root, { recursive: true, force: true });
    }
  }
});

test('a delayed extraction write failure settles physically before rejection and removes its temporary directory', { timeout: 10_000 }, async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-extraction-settlement-'));
  const originalOpen = fsPromises.open;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  let pending: Promise<unknown> | undefined;
  let observed: Promise<void> | undefined;
  let settled = false;
  try {
    const manifest = themeManifest();
    const store = new FileThemeArtifactStore(root);
    const artifact = await store.put(zip([['sample/manifest.json', JSON.stringify(manifest)], ...themeArchiveEntries()]));
    fsPromises.open = (async (...arguments_: Parameters<typeof originalOpen>) => {
      const relative = path.relative(root, String(arguments_[0]));
      if (arguments_[1] === 'wx' && relative.split(path.sep).some((part) => part.startsWith('.install-'))) {
        entered(); await gate; throw Object.assign(new Error('Storage capacity exhausted'), { code: 'ENOSPC' });
      }
      return originalOpen(...arguments_);
    }) as typeof originalOpen;
    pending = store.prepareInstallation({ release_id: '1', theme_id: '1', theme_key: manifest.key, version: manifest.version,
      artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest });
    observed = pending.then(() => { settled = true; }, () => { settled = true; });
    await Promise.race([started, pending.then(() => { throw new Error('Extraction completed without reaching the controlled write.'); })]);
    assert.equal(settled, false);
    const releases = path.join(root, 'installed', 'themes', manifest.key);
    assert.ok((await readdir(releases)).some((entry) => entry.startsWith('.install-')));
    finish(); await assert.rejects(pending, { code: 'ENOSPC' }); await observed;
    assert.deepEqual(await readdir(releases), []);
  } finally {
    finish(); if (observed) await observed;
    fsPromises.open = originalOpen;
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('platform-extraction-settlement-'));
    await rm(root, { recursive: true, force: true });
  }
});

test('default Platform stores and explicitly bound publisher stores persist independent bytes', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'platform-storage-ownership-'));
  const extensionRoot = path.join(temporary, 'extensions');
  const publisherRoot = path.join(temporary, 'marketplace');
  const previousExtensionRoot = process.env.EXTENSION_STORAGE_ROOT;
  const previousPublisherRoot = process.env.MARKETPLACE_STORAGE_ROOT;
  try {
    process.env.EXTENSION_STORAGE_ROOT = extensionRoot;
    process.env.MARKETPLACE_STORAGE_ROOT = publisherRoot;
    const content = Buffer.from('PK\u0003\u0004');
    for (const Constructor of [FilePluginArtifactStore, FileThemeArtifactStore, FileLanguageArtifactStore]) {
      const platform = new Constructor();
      const publisher = new Constructor(publisherRoot);
      const downloaded = await platform.put(content);
      await assert.rejects(readFile(marketplaceArtifactPath(publisherRoot, downloaded.object_key)), { code: 'ENOENT' });
      const published = await publisher.put(content);
      assert.equal(downloaded.object_key, published.object_key);
      assert.deepEqual(await platform.read(downloaded.object_key), content);
      await platform.remove(downloaded.object_key);
      assert.deepEqual(await publisher.read(published.object_key), content);
      await publisher.remove(published.object_key);
    }
    delete process.env.EXTENSION_STORAGE_ROOT;
    await assert.rejects(new FilePluginArtifactStore().put(content), MarketplaceArtifactError);
    process.env.EXTENSION_STORAGE_ROOT = 'relative/extensions';
    await assert.rejects(new FilePluginArtifactStore().put(content), MarketplaceArtifactError);
  } finally {
    if (previousExtensionRoot === undefined) delete process.env.EXTENSION_STORAGE_ROOT; else process.env.EXTENSION_STORAGE_ROOT = previousExtensionRoot;
    if (previousPublisherRoot === undefined) delete process.env.MARKETPLACE_STORAGE_ROOT; else process.env.MARKETPLACE_STORAGE_ROOT = previousPublisherRoot;
    assert.equal(path.dirname(temporary), path.resolve(tmpdir()));
    assert.ok(path.basename(temporary).startsWith('platform-storage-ownership-'));
    await rm(temporary, { recursive: true, force: true });
  }
});

test('archive inspection validates entries that follow the manifest', async () => {
  const archive = zip([
    ['sample/manifest.json', JSON.stringify(themeManifest())],
    ...themeArchiveEntries(),
    ['../outside.txt', 'unsafe'],
  ]);
  await assert.rejects(() => inspectThemeArchive(archive), /archive could not be inspected/u);
});

test('archive inspection requires the declared Theme entry', async () => {
  const archive = zip([
    ['sample/manifest.json', JSON.stringify(themeManifest())],
    ['sample/style.css', ':root {}'],
    ['sample/theme.json', '{}'],
  ]);
  await assert.rejects(() => inspectThemeArchive(archive), /Theme archive must contain templates|missing its declared entry/u);
});

test('archive inspection does not treat directory entries as Theme files', async () => {
  const archive = zip([
    ['sample/manifest.json', JSON.stringify(themeManifest())],
    ...themeArchiveEntries().filter(([name]) => name !== 'sample/style.css'),
    ['sample/style.css/', ''],
  ]);
  await assert.rejects(() => inspectThemeArchive(archive), /missing its declared entry/u);
});

test('archive inspection rejects semantically unsafe Theme assets before installation', async () => {
  const archive = zip([
    ['sample/manifest.json', JSON.stringify(themeManifest())],
    ...themeArchiveEntries().map(([name, value]) => [
      name,
      name === 'sample/style.css' ? 'body { color: red; }' : value,
    ] as const),
  ]);
  await assert.rejects(() => inspectThemeArchive(archive), /Theme archive assets are invalid/u);
});

test('Theme and Language releases with the same key install into separate physical authorities', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-marketplace-'));
  try {
    const themeContent = zip([['sample/manifest.json', JSON.stringify(themeManifest())], ...themeArchiveEntries()]);
    const languageManifest: LanguageManifest = { ...baseManifest(), locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bd', catalogs: [{ textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' }] };
    const languageRoot = new URL('../../../languages/bangla/', import.meta.url);
    const [pot, po, mo] = await Promise.all([
      readFile(new URL('platform.pot', languageRoot), 'utf8'),
      readFile(new URL('platform-bn.po', languageRoot), 'utf8'),
      readFile(new URL('platform-bn.mo', languageRoot)),
    ]);
    const languageContent = zip([['sample/manifest.json', JSON.stringify(languageManifest)], ['sample/platform.pot', pot], ['sample/platform-bn.po', po], ['sample/platform-bn.mo', mo]]);
    const themes = new FileThemeArtifactStore(root);
    const languages = new FileLanguageArtifactStore(root);
    const themeArtifact = await themes.put(themeContent);
    const languageArtifact = await languages.put(languageContent);
    const themeRelease = await themes.prepareInstallation({ release_id: '1', theme_id: '1', theme_key: 'sample', version: '1.0.0', artifact_object_key: themeArtifact.object_key, artifact_sha256: themeArtifact.sha256, manifest: themeManifest() });
    const languageRelease = await languages.prepareInstallation({ release_id: '2', language_id: '1', language_key: 'sample', version: '1.0.0', artifact_object_key: languageArtifact.object_key, artifact_sha256: languageArtifact.sha256, manifest: languageManifest });
    assert.match(themeRelease.release_path, /installed[\\/]themes[\\/]sample/u);
    assert.match(languageRelease.release_path, /installed[\\/]languages[\\/]sample/u);
    assert.notEqual(themeRelease.release_path, languageRelease.release_path);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Language archive inspection rejects catalogs whose PO and MO diverge', async () => {
  const languageManifest: LanguageManifest = { ...baseManifest(), locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bd', catalogs: [{ textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' }] };
  const languageRoot = new URL('../../../languages/bangla/', import.meta.url);
  const [pot, po, mo] = await Promise.all([
    readFile(new URL('platform.pot', languageRoot), 'utf8'),
    readFile(new URL('platform-bn.po', languageRoot), 'utf8'),
    readFile(new URL('platform-bn.mo', languageRoot)),
  ]);
  const changed = po.replace('msgstr "ড্যাশবোর্ড"', 'msgstr "ভিন্ন"');
  const archive = zip([
    ['manifest.json', JSON.stringify(languageManifest)],
    ['platform.pot', pot], ['platform-bn.po', changed], ['platform-bn.mo', mo],
  ]);
  await assert.rejects(() => inspectLanguageArchive(archive), /catalogs are invalid/u);
});

test('one signed Language release installs every owner catalog and rejects a partial second domain', async () => {
  const languageRoot = new URL('../../../languages/bangla/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', languageRoot), 'utf8')) as LanguageManifest;
  const entries: [string, string | Buffer][] = [['manifest.json', JSON.stringify(manifest)]];
  for (const catalog of manifest.catalogs) for (const name of [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry]) entries.push([name, await readFile(new URL(name, languageRoot))]);
  const inspected = await inspectLanguageArchive(zip(entries));
  assert.deepEqual(inspected.catalogs.map((catalog) => catalog.textDomain), ['platform', 'text-analysis', 'forms']);
  await assert.rejects(inspectLanguageArchive(zip(entries.filter(([name]) => name !== 'text-analysis-bn.mo'))), /missing its declared entry/u);
  await assert.rejects(inspectLanguageArchive(zip(entries.filter(([name]) => name !== 'forms-bn.mo'))), /missing its declared entry/u);
  await assert.rejects(inspectLanguageArchive(zip([...entries, ['unexpected.mjs', 'export const code=true']])), /unexpected files/u);
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-owner-language-'));
  try {
    const store = new FileLanguageArtifactStore(directory);
    const artifact = await store.put(zip(entries));
    const candidate = { release_id: '1', language_id: '1', language_key: manifest.key, version: manifest.version, artifact_object_key: artifact.object_key, artifact_sha256: artifact.sha256, manifest };
    const installed = await store.prepareInstallation(candidate);
    assert.deepEqual(await readFile(path.join(installed.release_path, 'forms-bn.mo')), await readFile(new URL('forms-bn.mo', languageRoot)));
    assert.deepEqual(await readFile(path.join(installed.release_path, 'text-analysis-bn.mo')), await readFile(new URL('text-analysis-bn.mo', languageRoot)));
    await rm(path.join(installed.release_path, 'text-analysis-bn.mo'));
    await assert.rejects(store.prepareInstallation(candidate), MarketplaceArtifactError);
    await writeFile(path.join(installed.release_path, 'text-analysis-bn.mo'), await readFile(new URL('text-analysis-bn.mo', languageRoot)));
    const repaired = await store.prepareInstallation(candidate);
    assert.deepEqual(await readFile(path.join(repaired.release_path, 'text-analysis-bn.mo')), await readFile(new URL('text-analysis-bn.mo', languageRoot)));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('installation accepts a structurally equal manifest with different object key order', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-marketplace-'));
  try {
    const archiveManifest = themeManifest();
    const content = zip([
      ['sample/manifest.json', JSON.stringify(archiveManifest)],
      ...themeArchiveEntries(),
    ]);
    const store = new FileThemeArtifactStore(root);
    const artifact = await store.put(content);
    const reorderedManifest: ThemeManifest = {
      translation: {
        sourceRoots: [...archiveManifest.translation!.sourceRoots],
        textDomain: archiveManifest.translation!.textDomain,
      },
      templatesDirectory: archiveManifest.templatesDirectory,
      themeConfigEntry: archiveManifest.themeConfigEntry,
      styleEntry: archiveManifest.styleEntry,
      slotApiVersion: archiveManifest.slotApiVersion,
      dependencies: [...archiveManifest.dependencies],
      allowedScopes: [...archiveManifest.allowedScopes],
      hostApi: archiveManifest.hostApi,
      version: archiveManifest.version,
      author: archiveManifest.author,
      summary: archiveManifest.summary,
      name: archiveManifest.name,
      key: archiveManifest.key,
    };

    const release = await store.prepareInstallation({
      release_id: '1',
      theme_id: '1',
      theme_key: 'sample',
      version: '1.0.0',
      artifact_object_key: artifact.object_key,
      artifact_sha256: artifact.sha256,
      manifest: reorderedManifest,
    });

    assert.match(release.release_path, /installed[\\/]themes[\\/]sample/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('missing stored artifacts fail with the typed Marketplace error', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'platform-marketplace-'));
  try {
    const store = new FileThemeArtifactStore(root);
    await assert.rejects(() => store.prepareInstallation({
      release_id: '1', theme_id: '1', theme_key: 'sample', version: '1.0.0',
      artifact_object_key: `${'a'.repeat(2)}/${'b'.repeat(62)}`,
      artifact_sha256: 'a'.repeat(64), manifest: themeManifest(),
    }), (error) => error instanceof MarketplaceArtifactError);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function baseManifest() {
  return {
    key: 'sample',
    name: 'Sample',
    summary: 'Sample Theme.',
    author: 'Platform Test Team',
    version: '1.0.0',
    hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'] as const,
    dependencies: [],
  };
}

function themeManifest(): ThemeManifest {
  return {
    ...baseManifest(),
    styleEntry: 'style.css',
    themeConfigEntry: 'theme.json',
    templatesDirectory: 'templates',
    slotApiVersion: 4,
    translation: { textDomain: 'sample', sourceRoots: ['src', 'templates'] },
  };
}

function themeArchiveEntries(root = 'sample/'): readonly (readonly [string, string])[] {
  const templates = ['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'];
  return [
    [`${root}style.css`, ':root { --site-primary: #123456; }'],
    [`${root}theme.json`, '{"version":3}'],
    ...templates.map((name) => [`${root}templates/${name}.html`, `<div>@slot('content')</div>`] as const),
  ];
}

function zip(entries: readonly (readonly [string, string | Buffer])[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const nameBytes = Buffer.from(name);
    const content = Buffer.isBuffer(value) ? value : Buffer.from(value);
    const checksum = crc32(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, content);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(content.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + content.length;
  }
  const centralSize = centralParts.reduce((size, part) => size + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function crc32(content: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of content) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
