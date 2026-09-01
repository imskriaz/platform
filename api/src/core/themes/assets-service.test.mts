import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ThemeManifest } from '@platform/extensions';
import type { ThemeArtifactStore } from '@platform/marketplace-client';
import { ThemeAssetService } from './assets-service.ts';

const templateNames = ['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'] as const;
const manifest: ThemeManifest = {
  key: 'external', name: 'External', summary: 'External Theme.', author: 'Test', version: '1.0.0',
  hostApi: 1, allowedScopes: ['site'], dependencies: [], slotApiVersion: 4,
  styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates',
  translation: { textDomain: 'external', sourceRoots: ['templates'] },
};

test('loads the active tenant Theme snapshot once per immutable release fingerprint', async () => {
  const root = await mkdtemp(join(tmpdir(), 'platform-active-theme-'));
  try {
    await mkdir(join(root, 'templates'));
    await writeFile(join(root, 'theme.json'), '{"version":3}', 'utf8');
    await writeFile(join(root, 'style.css'), ':root { --site-primary: #123456; }', 'utf8');
    await Promise.all(templateNames.map((name) => writeFile(
      join(root, 'templates', `${name}.html`),
      '<div>@slot(\'content\')</div>',
      'utf8',
    )));
    let preparations = 0;
    const artifacts: ThemeArtifactStore = {
      put: async () => { throw new Error('not used'); },
      read: async () => { throw new Error('not used'); },
      remove: async () => {},
      prepareInstallation: async () => { preparations += 1; return { release_path: root }; },
    };
    const row = {
      id: '1', theme_key: manifest.key, marketplace_release_id: '2', version: manifest.version,
      artifact_object_key: `${'a'.repeat(2)}/${'a'.repeat(62)}`,
      artifact_sha256: 'a'.repeat(64), manifest, installed_by_user_id: '1',
    };
    const readTransaction = async (_context: unknown, operation: (client: { query(): Promise<{ rows: typeof row[] }> }) => Promise<unknown>) => operation({
      query: async () => ({ rows: [row] }),
    });
    const service = new ThemeAssetService(artifacts, readTransaction as never);
    const first = await service.get('external');
    const second = await service.get('external');
    assert.equal(first?.snapshot.theme_key, 'external');
    assert.match(first?.etag ?? '', /^"[a-f0-9]{64}"$/u);
    assert.equal(second, first);
    assert.equal(preparations, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('serves one composed snapshot for a partial child Theme and its exact parent release', async () => {
  const root = await mkdtemp(join(tmpdir(), 'platform-child-theme-'));
  try {
    const parentRoot = join(root, 'parent');
    const childRoot = join(root, 'child');
    await Promise.all([mkdir(join(parentRoot, 'templates'), { recursive: true }), mkdir(join(childRoot, 'templates'), { recursive: true })]);
    await Promise.all([
      writeFile(join(parentRoot, 'theme.json'), '{"layout":{"wide":"80rem"}}', 'utf8'),
      writeFile(join(parentRoot, 'style.css'), ':root { --site-primary: #111111; --site-accent: #222222; }', 'utf8'),
      writeFile(join(childRoot, 'theme.json'), '{"layout":{"wide":"90rem"}}', 'utf8'),
      writeFile(join(childRoot, 'style.css'), ':root { --site-primary: #abcdef; }', 'utf8'),
      ...templateNames.map((name) => writeFile(join(parentRoot, 'templates', `${name}.html`), `<div>${name}: @slot('content')</div>`, 'utf8')),
      writeFile(join(childRoot, 'templates', 'page.html'), '<main>child: @slot(\'content\')</main>', 'utf8'),
    ]);
    const parentManifest: ThemeManifest = { ...manifest, key: 'parent-theme', name: 'Parent Theme' };
    const childManifest: ThemeManifest = {
      ...manifest,
      key: 'child-theme',
      name: 'Child Theme',
      dependencies: [{ key: parentManifest.key, version: parentManifest.version }],
    };
    const rows = [
      { id: '1', theme_key: parentManifest.key, marketplace_release_id: '11', version: '1.0.0', artifact_object_key: `aa/${'a'.repeat(62)}`, artifact_sha256: 'a'.repeat(64), manifest: parentManifest, installed_by_user_id: '1' },
      { id: '2', theme_key: childManifest.key, marketplace_release_id: '22', version: '1.0.0', artifact_object_key: `bb/${'b'.repeat(62)}`, artifact_sha256: 'b'.repeat(64), manifest: childManifest, installed_by_user_id: '1' },
    ];
    let preparations = 0;
    const artifacts: ThemeArtifactStore = {
      put: async () => { throw new Error('not used'); },
      read: async () => { throw new Error('not used'); },
      remove: async () => {},
      prepareInstallation: async ({ release_id }) => {
        preparations += 1;
        return { release_path: release_id === '11' ? parentRoot : childRoot };
      },
    };
    const readTransaction = async (_context: unknown, operation: (client: { query(): Promise<{ rows: typeof rows }> }) => Promise<unknown>) => operation({ query: async () => ({ rows }) });
    const service = new ThemeAssetService(artifacts, readTransaction as never);
    const first = await service.get(childManifest.key);
    const second = await service.get(childManifest.key);
    assert.equal(first?.snapshot.templates.page, '<main>child: @slot(\'content\')</main>');
    assert.equal(first?.snapshot.templates.single, '<div>single: @slot(\'content\')</div>');
    assert.equal(first?.snapshot.custom_properties['--site-primary'], '#abcdef');
    assert.equal(first?.snapshot.custom_properties['--site-accent'], '#222222');
    assert.equal((first?.snapshot.configuration.layout as { wide?: string } | undefined)?.wide, '90rem');
    assert.equal(second, first);
    assert.equal(preparations, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
