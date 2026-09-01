import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ThemeManifest } from '@platform/extensions';
import type { ThemeArtifactStore } from '@platform/marketplace-client';
import type { InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { composeThemeAssets, loadInstalledThemeRelease, ThemeRegistry } from './registry.ts';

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

test('loads and validates installed declarative Theme assets before activation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'platform-theme-'));
  try {
    await mkdir(join(root, 'templates'));
    await writeFile(join(root, 'theme.json'), '{"version":3}', 'utf8');
    await writeFile(join(root, 'style.css'), ':root { --site-primary: #123456; }', 'utf8');
    await Promise.all(['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'].map((name) => (
      writeFile(join(root, 'templates', `${name}.html`), '<div>@slot(\'content\')</div>', 'utf8')
    )));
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
    assert.deepEqual(Object.keys(loaded.templates).sort(), ['archive', 'author', 'category', 'index', 'not-found', 'page', 'search', 'single', 'singular', 'tag']);
    assert.equal(loaded.customProperties['--site-primary'], '#123456');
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
