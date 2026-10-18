import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ThemeManifest } from '@platform/extensions';
import type { ThemeArtifactStore } from '@platform/marketplace-client';
import { TEMPLATE_SOURCE_LIMIT } from '@platform/extensions/theme-template-parser';
import type { InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { builtInThemeManifests, builtInThemeRegistry, compiledThemeAssets, composeThemeAssets, createCompiledThemeAssetLoader, loadInstalledThemeRelease, ThemeRegistry } from './registry.ts';
import { ExtensionReleaseLoadError } from '../extension-installation/reconciler.ts';

const theme = (key: string, dependencies: ThemeManifest['dependencies'] = []): ThemeManifest => ({
  key,
  name: key,
  summary: `${key} Theme.`,
  author: 'Platform Core Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform', 'network', 'site'],
  dependencies,
  slotApiVersion: 4,
  styleEntry: 'style.css',
  themeConfigEntry: 'theme.json',
  templatesDirectory: 'templates',
  translation: { textDomain: key, sourceRoots: ['src'] },
});

test('Theme registry rejects malformed and unavailable dependencies', () => {
  assert.throws(() => new ThemeRegistry([{ ...theme('default'), version: 'latest' }]), /invalid/u);
  assert.throws(() => new ThemeRegistry([
    theme('default'),
    theme('dependent', [{ key: 'missing', version: '1.0.0' }]),
  ]), /requires unavailable dependency/u);
});

test('Theme registry rejects dependency cycles', () => {
  assert.throws(() => new ThemeRegistry([
    theme('default', [{ key: 'second', version: '1.0.0' }]),
    theme('second', [{ key: 'default', version: '1.0.0' }]),
  ]), /dependency cycle/u);
});

test('compiled Theme registration reads immutable canonical HTML without changing synchronous fallback or part choices', async () => {
  assert.equal(builtInThemeRegistry().defaultTheme().key, 'twentytwentyfive');
  assert.deepEqual(builtInThemeRegistry().templatePartSources('twentytwentyfive'), {});
  const [first, duplicate] = await Promise.all([compiledThemeAssets(), compiledThemeAssets()]);
  assert.equal(first.length, builtInThemeManifests.length);
  const registry = new ThemeRegistry(builtInThemeManifests, new Map(first.map((asset) => [asset.manifest.key, asset])));
  for (const asset of first) {
    assert.equal(duplicate.find((candidate) => candidate.manifest.key === asset.manifest.key), asset);
    assert.ok(Object.isFrozen(asset) && Object.isFrozen(asset.templates) && Object.isFrozen(asset.config));
    const packageName = asset.manifest.key === 'community' ? '@platform/theme-community/manifest' : '@platform/theme-twentytwentyfive/manifest';
    const root = dirname(fileURLToPath(import.meta.resolve(packageName)));
    assert.equal(asset.templates.page, await readFile(join(root, 'templates/page.html'), 'utf8'));
    assert.equal(asset.templates.single, await readFile(join(root, 'templates/single.html'), 'utf8'));
    assert.notEqual(asset.templates.page, asset.templates.single);
    for (const name of ['header.compact', 'footer.stacked', 'navigation.stacked']) {
      assert.equal(asset.templates[name], await readFile(join(root, 'templates', `${name}.html`), 'utf8'));
    }
    assert.equal(registry.assets(asset.manifest.key), asset);
    assert.equal(registry.templatePartSources(asset.manifest.key), asset.templates);
    assert.ok(Object.keys(registry.templatePartSources(asset.manifest.key)).some((name) => name.startsWith('header.')));
  }
});

test('compiled loads share each pinned version and retry a failed package without re-reading a successful sibling', async () => {
  const assets = new Map((await compiledThemeAssets()).map((asset) => [asset.manifest.key, asset]));
  const calls = new Map<string, number>();
  const load = createCompiledThemeAssetLoader(async (manifest) => {
    const count = (calls.get(manifest.key) ?? 0) + 1; calls.set(manifest.key, count);
    if (manifest.key === 'twentytwentyfive' && count === 1) throw new Error('Unavailable source storage');
    return assets.get(manifest.key)!;
  });
  await Promise.all([load(), load()].map((pending) => assert.rejects(pending, /Unavailable source storage/u)));
  assert.equal(calls.get('twentytwentyfive'), 1); assert.equal(calls.get('community'), 1);
  const recovered = await load(); await load();
  assert.equal(calls.get('twentytwentyfive'), 2); assert.equal(calls.get('community'), 1);
  assert.equal(recovered.find(({ manifest }) => manifest.key === 'community'), assets.get('community'));
});

test('a foreign compiled version cannot enter the registration cache', async () => {
  const assets = new Map((await compiledThemeAssets()).map((asset) => [asset.manifest.key, asset]));
  let foreign = true;
  const load = createCompiledThemeAssetLoader(async (manifest) => {
    const asset = assets.get(manifest.key)!;
    return foreign ? { ...asset, manifest: { ...asset.manifest, version: '2.0.0' } } : asset;
  });
  await assert.rejects(load(), ExtensionReleaseLoadError);
  foreign = false; assert.equal((await load()).length, builtInThemeManifests.length);
});

test('loads and validates installed declarative Theme assets before activation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'platform-theme-'));
  try {
    await mkdir(join(root, 'templates'));
    await writeFile(join(root, 'theme.json'), '{"version":3}', 'utf8');
    await writeFile(join(root, 'style.css'), ':root { --site-primary: #123456; }', 'utf8');
    await Promise.all(['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'].map((name) => (
      writeFile(join(root, 'templates', `${name}.html`), '<div>@slot(\'content\')</div>', 'utf8')
    )));
    const variant = '<header data-theme-part="header.compact">@slot(\'brand\')</header>';
    await writeFile(join(root, 'templates/header.compact.html'), variant, 'utf8');
    const manifest = theme('external');
    const release: InstalledExtensionRelease<ThemeManifest> = {
      id: '1', family: 'theme', key: manifest.key, releaseId: '2', version: manifest.version,
      artifactObjectKey: `${'a'.repeat(2)}/${'a'.repeat(62)}`,
      artifactSha256: 'a'.repeat(64), manifest, state: 'staged', installedByUserId: '1',
    };
    const artifacts: ThemeArtifactStore = {
      put: async () => { throw new Error('not used'); },
      read: async () => { throw new Error('not used'); },
      remove: async () => {},
      prepareInstallation: async () => ({ release_path: root }),
    };
    const loaded = await loadInstalledThemeRelease(release, artifacts);
    assert.equal(loaded.manifest.key, 'external');
    assert.deepEqual(Object.keys(loaded.templates).sort(), ['archive', 'author', 'category', 'header.compact', 'index', 'not-found', 'page', 'search', 'single', 'singular', 'tag']);
    assert.equal(loaded.templates['header.compact'], variant);
    assert.equal(loaded.customProperties['--site-primary'], '#123456');
    for (const invalid of ['<script>alert(1)</script>', 'x'.repeat(TEMPLATE_SOURCE_LIMIT + 1)]) {
      await writeFile(join(root, 'templates/page.html'), invalid, 'utf8');
      await assert.rejects(loadInstalledThemeRelease(release, artifacts), ExtensionReleaseLoadError);
    }
    await rm(join(root, 'templates/page.html'));
    await assert.rejects(loadInstalledThemeRelease(release, artifacts), ExtensionReleaseLoadError);
    await writeFile(join(root, 'templates/page.html'), '<div>@slot(\'content\')</div>', 'utf8');
    assert.equal((await loadInstalledThemeRelease(release, artifacts)).templates.page, '<div>@slot(\'content\')</div>');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('composes child Theme assets in dependency order with child overrides', () => {
  const parentManifest = theme('parent');
  const childManifest = theme('child', [{ key: 'parent', version: parentManifest.version }]);
  const parent = {
    manifest: parentManifest,
    config: { layout: 'parent', inherited: true }, stylesheet: '',
    customProperties: { '--site-primary': '#111111', '--site-secondary': '#222222' },
    templates: { index: 'parent-index', single: 'parent-single', page: 'parent-page', archive: 'parent-archive', category: 'parent-category', tag: 'parent-tag', author: 'parent-author', search: 'parent-search', singular: 'parent-singular', 'not-found': 'parent-not-found' },
  };
  const child = {
    manifest: childManifest,
    config: { layout: 'child' }, stylesheet: '',
    customProperties: { '--site-primary': '#333333' },
    templates: { index: 'child-index', page: 'child-page' },
  };
  const result = composeThemeAssets([child, parent]);
  const effective = result.find(({ manifest }) => manifest.key === 'child')!;
  assert.equal(effective.templates.index, 'child-index');
  assert.equal(effective.templates.page, 'child-page');
  assert.equal(effective.customProperties['--site-secondary'], '#222222');
  assert.equal(effective.config.layout, 'child');
  assert.deepEqual(result.map(({ manifest }) => manifest.key), ['child', 'parent']);
});
