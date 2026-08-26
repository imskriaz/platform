import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  if (!key?.startsWith('--')) continue;
  if (key === '--check') { args.set('check', 'true'); continue; }
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${key}.`);
  args.set(key.slice(2), value); index += 1;
}
const poPath = required('po');
const potPath = required('pot');
const moPath = required('mo');
const locale = required('locale');
const project = args.get('project') ?? 'AlumniCommons 1.0.0';
const messages = parsePO(await fs.readFile(poPath, 'utf8'));
const outputs = new Map([
  [potPath, poDocument(messages, false, locale, project)],
  [moPath, moDocument(messages, locale, project)],
]);
if (process.argv.includes('--check')) {
  const stale = [];
  for (const [file, expected] of outputs) {
    const actual = await fs.readFile(file).catch(() => undefined);
    if (!actual?.equals(typeof expected === 'string' ? Buffer.from(expected) : expected)) stale.push(file);
  }
  if (stale.length) throw new Error(`Generated Gettext catalogs are stale: ${stale.join(', ')}`);
} else {
  await Promise.all([...outputs].map(async ([file, content]) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); }));
}

function required(name) { const value = args.get(name); if (!value) throw new Error(`--${name} is required.`); return path.resolve(value); }
function parsePO(source) {
  const result = [];
  for (const block of source.replaceAll('\r\n', '\n').split(/\n{2,}/u)) {
    const lines = block.split('\n').filter(Boolean); if (!lines.length || lines[0] === 'msgid ""') continue;
    if (lines.length !== 2 || !lines[0]?.startsWith('msgid ') || !lines[1]?.startsWith('msgstr ')) throw new Error('PO entries must use one literal msgid and msgstr.');
    const id = JSON.parse(lines[0].slice(6)); const translation = JSON.parse(lines[1].slice(7));
    if (typeof id !== 'string' || !id || typeof translation !== 'string' || !translation) throw new Error('PO entries must contain non-empty strings.');
    result.push([id, translation]);
  }
  result.sort(([left], [right]) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
  if (new Set(result.map(([id]) => id)).size !== result.length) throw new Error('PO entries contain duplicate msgids.');
  return result;
}
function poDocument(messages, translated, locale, project) {
  const headers = translated
    ? `Project-Id-Version: ${project}\nLanguage: ${locale}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: nplurals=2; plural=(n != 1);\n`
    : `Project-Id-Version: ${project}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`;
  const lines = ['msgid ""', 'msgstr ""', ...headers.split('\n').filter(Boolean).map((line) => JSON.stringify(`${line}\n`)), ''];
  for (const [id] of messages) lines.push(`msgid ${JSON.stringify(id)}`, 'msgstr ""', '');
  return `${lines.join('\n')}\n`;
}
function moDocument(messages, locale, project) {
  const metadata = `Project-Id-Version: ${project}\nLanguage: ${locale}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: nplurals=2; plural=(n != 1);\n`;
  const entries = [['', metadata], ...messages]; const originals = entries.map(([value]) => Buffer.from(value)); const translations = entries.map(([, value]) => Buffer.from(value));
  const table = 28; const originalsTable = table; const translationsTable = originalsTable + entries.length * 8; let offset = translationsTable + entries.length * 8;
  const originalOffsets = originals.map((value) => { const result = offset; offset += value.length + 1; return result; }); const translationOffsets = translations.map((value) => { const result = offset; offset += value.length + 1; return result; });
  const result = Buffer.alloc(offset); result.writeUInt32LE(0x950412de, 0); result.writeUInt32LE(entries.length, 8); result.writeUInt32LE(originalsTable, 12); result.writeUInt32LE(translationsTable, 16);
  originals.forEach((value, index) => { result.writeUInt32LE(value.length, originalsTable + index * 8); result.writeUInt32LE(originalOffsets[index], originalsTable + index * 8 + 4); value.copy(result, originalOffsets[index]); });
  translations.forEach((value, index) => { result.writeUInt32LE(value.length, translationsTable + index * 8); result.writeUInt32LE(translationOffsets[index], translationsTable + index * 8 + 4); value.copy(result, translationOffsets[index]); });
  return result;
}
