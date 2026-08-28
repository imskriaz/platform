import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = parseArgs(process.argv.slice(2));
const catalogPath = requiredPath(args, 'catalog');
const roots = args.getAll('root');
if (!roots.length) throw new Error('At least one --root is required.');
const catalog = await readCatalog(catalogPath);
const sources = new Set();
for (const root of roots) for (const file of await sourceFiles(path.resolve(root))) {
  if (/\.test\.[cm]?[jt]sx?$/u.test(file) || /(?:^|[\\/])__tests__(?:[\\/]|$)/u.test(file)) continue;
  extractMessages(await fs.readFile(file, 'utf8')).forEach((message) => sources.add(message));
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

function extractMessages(source) {
  const messages = [];
  const call = /(?:__|translate|gettext|ngettext)\s*\(\s*(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/gu;
  let match;
  while ((match = call.exec(source)) !== null) {
    const value = decodeLiteral(match[1], match[2]);
    if (value !== undefined && value.length > 0 && !value.includes('${')) messages.push(value);
  }
  return messages;
}
function decodeLiteral(quote, value) {
  if (quote === '"') { try { return JSON.parse(`"${value}"`); } catch { return undefined; } }
  if (quote === "'") return value.replaceAll("\\'", "'").replaceAll('\\\\', '\\');
  return value.replaceAll('\\`', '`').replaceAll('\\\\', '\\');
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
    if (reading && line.startsWith('"')) {
      current += JSON.parse(line);
      continue;
    }
    reading = false;
  }
  if (current) result.add(current);
  return result;
}
