import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { parseLanguageManifest, parsePluginManifest, parseThemeManifest } from '../src/manifest.ts';

const family = process.argv[process.argv.indexOf('--family') + 1];
const manifestFile = process.argv[process.argv.indexOf('--manifest') + 1] ?? 'manifest.json';
if (!['plugin', 'theme', 'language'].includes(family ?? '')) throw new Error('--family must be plugin, theme, or language.');
const manifestPath = path.resolve(manifestFile);
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const parsed = family === 'plugin' ? parsePluginManifest(manifest) : family === 'theme' ? parseThemeManifest(manifest) : parseLanguageManifest(manifest);
const root = path.dirname(manifestPath);
// A Plugin's serverEntry is the deterministic artifact builder's output, not
// a source-tree file. build-plugin-marketplace verifies and emits server.mjs.
if (family === 'theme') { await requireFile(parsed.styleEntry); await requireFile(parsed.themeConfigEntry); await requireFile(`${parsed.templatesDirectory}/index.html`); }
if (family === 'language') {
  if ('textDomain' in parsed) {
    await requireFile(parsed.templateEntry);
    await requireFile(parsed.sourceEntry);
    await requireFile(parsed.translationEntry);
  }
}
async function requireFile(relative) {
  // Resolve both the manifest root and asset through the filesystem so a
  // symlink cannot make a seemingly-confined required asset escape the
  // extension directory. Marketplace validation applies the same boundary.
  const rootReal = await fs.realpath(root).catch(() => undefined);
  const target = path.resolve(root, relative);
  const targetReal = await fs.realpath(target).catch(() => undefined);
  const relativeToRoot = rootReal && targetReal ? path.relative(rootReal, targetReal) : '';
  const outside = !rootReal || !targetReal || relativeToRoot === '..' || relativeToRoot.startsWith(`..${path.sep}`) || path.isAbsolute(relativeToRoot);
  const stat = await fs.lstat(target).catch(() => undefined);
  if (outside || !stat?.isFile() || stat.isSymbolicLink()) {
    throw new Error(`Required ${family} asset is missing or escapes the extension root: ${relative}`);
  }
}
