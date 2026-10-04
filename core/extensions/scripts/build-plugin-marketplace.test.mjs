import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import yauzl from 'yauzl';
import { buildPluginReleaseArtifact } from './build-plugin-marketplace.mjs';
import { resolveWorkspaceExtension } from './workspace-extensions.mjs';
import { PLUGIN_UI_SDK_IMPORT, PLUGIN_UI_MAX_BYTES } from '../src/plugin-ui.ts';

const pluginRoot = await resolveWorkspaceExtension('plugin', 'whatsapp-baileys');

test('builds the exact deterministic independently installable Marketplace ZIP', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-baileys-release-'));
  try {
    const firstPath = path.join(directory, 'first.zip');
    const secondPath = path.join(directory, 'second.zip');
    const options = { packageRoot: pluginRoot };
    const first = await buildPluginReleaseArtifact({ ...options, outputPath: firstPath });
    const second = await buildPluginReleaseArtifact({ ...options, outputPath: secondPath });
    assert.equal(first.sha256, second.sha256);
    assert.deepEqual(await readFile(firstPath), await readFile(secondPath));
    const entries = await readZip(firstPath);
    assert.deepEqual([...entries.keys()], ['manifest.json', 'server.mjs', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']);
    const manifest = JSON.parse(entries.get('manifest.json').toString('utf8'));
    assert.deepEqual(manifest, { key: 'whatsapp-baileys', name: 'WhatsApp Web', summary: 'Community-maintained linked-device WhatsApp delivery.', author: 'Platform Community', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network'], dependencies: [], serverEntry: 'server.mjs', translation: { textDomain: 'whatsapp-baileys', sourceRoots: ['src'] } });
    assert.match(entries.get('THIRD_PARTY_NOTICES.txt').toString('utf8'), /@whiskeysockets\/baileys@7\.0\.0-rc\.?14/u);
    assert.match(entries.get('LICENSE').toString('utf8'), /Copyright \(c\) 2025 Rajeh Taher\/WhiskeySockets/u);
    assert.equal([...entries.keys()].some((name) => /\.tsx?$|\.map$/u.test(name)), false);
    const serverPath = path.join(directory, 'server.mjs');
    await writeFile(serverPath, entries.get('server.mjs'));
    const namespace = await import(`${pathToFileURL(serverPath).href}?release=${first.sha256}`);
    assert.deepEqual(Object.keys(namespace), ['registration']);
    assert.equal(typeof namespace.registration.registerNotificationDrivers, 'function');
    assert.equal(typeof namespace.registration.registerManagedChannelConnections, 'function');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('accepts valid Plugin manifest properties in any JSON key order', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-plugin-manifest-'));
  try {
    const manifestPath = path.join(pluginRoot, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    const reordered = Object.fromEntries(Object.entries(manifest).reverse());
    const packageRoot = path.join(directory, 'plugin');
    await mkdir(packageRoot, { recursive: true });
    await Promise.all([
      writeFile(path.join(packageRoot, 'manifest.json'), `${JSON.stringify(reordered)}\n`),
      writeFile(path.join(packageRoot, 'LICENSE'), 'license\n'),
      writeFile(path.join(packageRoot, 'src.mjs'), 'export const registration = {};\n'),
    ]);
    await assert.doesNotReject(buildPluginReleaseArtifact({ packageRoot, entryPoint: 'src.mjs', outputPath: path.join(directory, 'release.zip') }));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('independently builds a signed-archive-ready React UI with one host SDK external and no duplicate React', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-plugin-ui-'));
  try {
    const reference = await resolveWorkspaceExtension('plugin', 'text-analysis');
    const first = await buildPluginReleaseArtifact({ packageRoot: reference, outputPath: path.join(directory, 'first.zip') });
    const second = await buildPluginReleaseArtifact({ packageRoot: reference, outputPath: path.join(directory, 'second.zip') });
    assert.equal(first.sha256, second.sha256);
    const entries = await readZip(first.outputPath);
    assert.ok(entries.has('ui.mjs'));
    const source = entries.get('ui.mjs').toString('utf8');
    assert.ok(Buffer.byteLength(source) <= PLUGIN_UI_MAX_BYTES);
    assert.ok(source.includes(PLUGIN_UI_SDK_IMPORT));
    assert.doesNotMatch(source, /react\/jsx-runtime|node_modules|react\.production|createRoot/u);
    assert.deepEqual(JSON.parse(entries.get('manifest.json').toString('utf8')).ui.screens, ['text-analysis.analyzer']);
    assert.ok(JSON.parse(entries.get('manifest.json').toString('utf8')).ui.messages.includes('The request could not be completed.'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('UI artifact packaging rejects undeclared and stale source catalog entries', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-plugin-ui-catalog-'));
  try {
    const reference = await resolveWorkspaceExtension('plugin', 'text-analysis');
    const manifest = JSON.parse(await readFile(path.join(reference, 'manifest.json'), 'utf8'));
    await mkdir(path.join(directory, 'ui'));
    await Promise.all([
      writeFile(path.join(directory, 'src.mjs'), 'export const registration = {};'),
      writeFile(path.join(directory, 'LICENSE'), 'license'),
      writeFile(path.join(directory, 'ui/index.tsx'), await readFile(path.join(reference, 'ui/index.tsx'))),
      writeFile(path.join(directory, 'ui/records.tsx'), await readFile(path.join(reference, 'ui/records.tsx'))),
    ]);
    for (const messages of [manifest.ui.messages.slice(1), [...manifest.ui.messages, 'Unused UI label']]) {
      await writeFile(path.join(directory, 'manifest.json'), JSON.stringify({ ...manifest, ui: { ...manifest.ui, messages } }));
      await assert.rejects(buildPluginReleaseArtifact({ packageRoot: directory, entryPoint: 'src.mjs', outputPath: path.join(directory, 'invalid.zip') }), /complete literal source catalog/u);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

function readZip(filename) {
  return new Promise((resolve, reject) => {
    yauzl.open(filename, { lazyEntries: true, validateEntrySizes: true }, (error, archive) => {
      if (error || !archive) return reject(error ?? new Error('ZIP could not be opened.'));
      const entries = new Map(); archive.on('error', reject); archive.on('entry', (entry) => { if (/\/$/u.test(entry.fileName)) return reject(new Error('Release ZIP contains a directory entry.')); archive.openReadStream(entry, (streamError, stream) => { if (streamError || !stream) return reject(streamError ?? new Error('ZIP entry could not be read.')); const chunks = []; stream.on('data', (chunk) => chunks.push(chunk)); stream.on('error', reject); stream.on('end', () => { entries.set(entry.fileName, Buffer.concat(chunks)); archive.readEntry(); }); }); }); archive.on('end', () => resolve(entries)); archive.readEntry();
    });
  });
}
