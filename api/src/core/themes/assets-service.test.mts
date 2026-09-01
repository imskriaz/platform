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
    assert.equal(first?.etag, `"${'a'.repeat(64)}"`);
    assert.equal(second, first);
    assert.equal(preparations, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
