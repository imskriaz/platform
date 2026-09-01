import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileLanguageArtifactStore, FileThemeArtifactStore, inspectLanguageArchive, inspectThemeArchive, marketplaceArtifactPath } from './artifacts.ts';
import { MarketplaceArtifactError } from './errors.ts';
import type { LanguageManifest, ThemeManifest } from './types.ts';

test('artifact paths are content-addressed and confined to storage', () => {
  assert.match(marketplaceArtifactPath('/tmp/marketplace', `${'a'.repeat(2)}/${'b'.repeat(62)}`), /marketplace/u);
  assert.throws(() => marketplaceArtifactPath('/tmp/marketplace', '../outside'), /invalid/u);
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
    const languageManifest: LanguageManifest = { ...baseManifest(), locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bd', textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' };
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
  const languageManifest: LanguageManifest = { ...baseManifest(), locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bd', textDomain: 'platform', templateEntry: 'platform.pot', sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo' };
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
