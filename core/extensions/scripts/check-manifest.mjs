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
if (family === 'plugin') await requireFile(parsed.serverEntry);
if (family === 'theme') { await requireFile(parsed.styleEntry); await requireFile(parsed.themeConfigEntry); await requireFile(`${parsed.templatesDirectory}/index.html`); }
if (family === 'language') {
  if ('textDomain' in parsed) {
    await requireFile(parsed.templateEntry);
    await requireFile(parsed.sourceEntry);
    await requireFile(parsed.translationEntry);
  }
}
async function requireFile(relative) { const target = path.resolve(root, relative); if (!target.startsWith(`${root}${path.sep}`) || !(await fs.stat(target).catch(() => undefined))?.isFile()) throw new Error(`Required ${family} asset is missing: ${relative}`); }
