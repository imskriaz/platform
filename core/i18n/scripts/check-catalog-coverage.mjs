import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const args = parseArgs(process.argv.slice(2));
const catalogPath = requiredPath(args, 'catalog');
const roots = args.getAll('root');
if (!roots.length) throw new Error('At least one --root is required.');
const catalog = await readCatalog(catalogPath);
const sources = new Set();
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

function extractMessages(file, source) {
  const messages = new Set();
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, scriptKind(file));
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (name === '__' || name === 'translate') {
        collectStrings(node.arguments[0], messages);
        collectObjectPropertyStrings(node.arguments[2], 'plural', messages);
      }
      if (name === 'gettext') collectStrings(node.arguments[node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) ? 0 : 1], messages);
      if (name === 'ngettext') {
        const offset = node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) ? 0 : 1;
        collectStrings(node.arguments[offset], messages);
        collectStrings(node.arguments[offset + 1], messages);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return [...messages];
}
function collectStrings(node, messages) {
  if (!node) return;
  if (ts.isStringLiteralLike(node)) {
    if (node.text && !node.text.includes('${')) messages.add(node.text);
    return;
  }
  if (ts.isParenthesizedExpression(node)) {
    collectStrings(node.expression, messages);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collectStrings(node.whenTrue, messages);
    collectStrings(node.whenFalse, messages);
  }
}
function collectObjectPropertyStrings(node, property, messages) {
  if (!node || !ts.isObjectLiteralExpression(node)) return;
  for (const member of node.properties) {
    if (!ts.isPropertyAssignment(member)) continue;
    const name = ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) ? member.name.text : undefined;
    if (name === property) collectStrings(member.initializer, messages);
  }
}
function scriptKind(file) {
  if (/\.tsx$/iu.test(file)) return ts.ScriptKind.TSX;
  if (/\.jsx$/iu.test(file)) return ts.ScriptKind.JSX;
  if (/\.[cm]?ts$/iu.test(file)) return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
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
