import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const family = process.argv[process.argv.indexOf('--family') + 1];
const manifestFile = process.argv[process.argv.indexOf('--manifest') + 1] ?? 'alumnicommons.json';
if (!['plugin', 'theme', 'language'].includes(family ?? '')) throw new Error('--family must be plugin, theme, or language.');
const manifestPath = path.resolve(manifestFile);
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const key = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const version = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;
if (!manifest || typeof manifest !== 'object' || !key.test(manifest.key) || typeof manifest.name !== 'string' || !manifest.name.trim() || !version.test(manifest.version) || manifest.hostApi !== 1 || !Array.isArray(manifest.allowedScopes) || !Array.isArray(manifest.dependencies)) throw new Error('The extension manifest identity is invalid.');
const root = path.dirname(manifestPath);
if (family === 'plugin' && manifest.serverEntry !== 'server.mjs') throw new Error('Plugin manifest must declare server.mjs.');
if (family === 'theme') { await requireFile('style.css'); await requireFile('theme.json'); await requireFile('templates/index.html'); }
if (family === 'language') { if (typeof manifest.locale !== 'string' || typeof manifest.textDomain !== 'string') throw new Error('Language locale and textDomain are required.'); await requireFile(manifest.templateEntry ?? 'languages/alumnicommons.pot'); await requireFile(manifest.sourceEntry ?? 'languages/alumnicommons.po'); await requireFile(manifest.translationEntry ?? 'languages/alumnicommons.mo'); }
async function requireFile(relative) { const target = path.resolve(root, relative); if (!target.startsWith(`${root}${path.sep}`) || !(await fs.stat(target).catch(() => undefined))?.isFile()) throw new Error(`Required ${family} asset is missing: ${relative}`); }
