import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { extractMessages } from './extract-messages.mjs';
import { parsePluginManifest } from '../../extensions/src/manifest.ts';

const args = parseArgs(process.argv.slice(2));
const catalogPath = requiredPath(args, 'catalog');
const roots = args.getAll('root');
if (!roots.length) throw new Error('At least one --root is required.');
const catalog = await readCatalog(catalogPath);
const sources = new Set();
const manifestPath = args.get('manifest');
if (manifestPath) {
  const manifest = parsePluginManifest(JSON.parse(await fs.readFile(path.resolve(manifestPath), 'utf8')));
  if (!manifest.translation) throw new Error('Owner catalog coverage requires the declared translation domain.');
  for (const message of [...Object.values(manifest.contributions?.messages ?? {}), ...(manifest.runtime?.messages ?? []), ...(manifest.application?.messages ?? []), ...(manifest.blocks?.messages ?? []), ...(manifest.ui?.messages ?? [])]) sources.add(message);
}
for (const root of roots) for (const file of await sourceFiles(path.resolve(root))) {
  if (/\.test\.[cm]?[jt]sx?$/u.test(file) || /(?:^|[\\/])__tests__(?:[\\/]|$)/u.test(file)) continue;
  extractMessages(file, await fs.readFile(file, 'utf8')).forEach((message) => sources.add(message));
}
const missing = [...sources].filter((message) => !catalog.has(message)).sort((left, right) => left.localeCompare(right));
if (missing.length) throw new Error(`Catalog is missing ${missing.length} source message(s): ${missing.slice(0, 20).join(' | ')}${missing.length > 20 ? ' | …' : ''}`);
if (!sources.size) throw new Error('Catalog coverage found no literal translation calls.');
process.stdout.write(`Catalog coverage passed: ${sources.size} literal source messages checked.\n`);

function parseArgs(values) {
  const result = new Map();
  for (let index = 0; index < values.length; index += 1) {
    const key = values[index];
    if (!key?.startsWith('--') || !values[index + 1] || values[index + 1].startsWith('--')) throw new Error('Expected --catalog or --root followed by a value.');
    const name = key.slice(2);
    if (!['catalog','root','manifest'].includes(name) || name !== 'root' && result.has(name)) throw new Error('Catalog coverage arguments are invalid.');
    const list = result.get(name) ?? [];
    list.push(values[++index]);
    result.set(name, list);
  }
  return { get(name) { return result.get(name)?.[0]; }, getAll(name) { return result.get(name) ?? []; } };
}
function requiredPath(args, name) { const value = args.get(name); if (!value) throw new Error(`--${name} is required.`); return path.resolve(value); }

async function sourceFiles(root) {
  const stat = await fs.stat(root).catch(() => undefined);
  if (!stat?.isDirectory()) throw new Error(`Catalog coverage root is unavailable: ${root}`);
  const files = [];
  for (const name of await fs.readdir(root)) {
    const target = path.join(root, name);
    const child = await fs.stat(target);
    if (child.isDirectory()) files.push(...await sourceFiles(target));
    else if (child.isFile() && /\.[cm]?[jt]sx?$/u.test(name)) files.push(target);
  }
  return files;
}

async function readCatalog(file) {
  const result = new Set();
  let current;
  let reading = false;
  for (const line of await fs.readFile(file, 'utf8').then((value) => value.replaceAll('\r\n', '\n').split('\n'))) {
    if (!line.trim()) { if (current) result.add(current); current = undefined; reading = false; continue; }
    if (line.startsWith('msgid ')) {
      if (current) result.add(current);
      current = JSON.parse(line.slice('msgid '.length));
      reading = true;
      continue;
    }
    if (line.startsWith('msgid_plural ')) {
      const plural = JSON.parse(line.slice('msgid_plural '.length));
      if (plural) result.add(plural);
      reading = false;
      continue;
    }
    if (reading && line.startsWith('"')) {
      current += JSON.parse(line);
      continue;
    }
    reading = false;
  }
  if (current) result.add(current);
  return result;
}
