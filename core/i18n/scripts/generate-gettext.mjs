import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { gettextCatalogKey, parseGettextPO } from '../src/index.ts';

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  if (!key?.startsWith('--')) continue;
  if (key === '--check') { args.set('check', 'true'); continue; }
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${key}.`);
  args.set(key.slice(2), value); index += 1;
}
const poPath = requiredPath('po');
const potPath = requiredPath('pot');
const moPath = requiredPath('mo');
const locale = requiredValue('locale');
const project = args.get('project') ?? 'Platform 1.0.0';
if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new Error('--locale must be a canonical locale.');
if (!project || project.length > 160 || /[\r\n\0]/u.test(project)) throw new Error('--project is invalid.');
const catalog = parseGettextPO(await fs.readFile(poPath, 'utf8'));
const outputs = new Map([
  [potPath, poDocument(catalog.messages, false, locale, project)],
  [moPath, moDocument(catalog.messages, locale, project, catalog.pluralForms)],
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

function requiredValue(name) { const value = args.get(name); if (!value) throw new Error(`--${name} is required.`); return value; }
function requiredPath(name) { return path.resolve(requiredValue(name)); }
function poDocument(messages, translated, locale, project) {
  const headers = translated
    ? `Project-Id-Version: ${project}\nLanguage: ${locale}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: nplurals=2; plural=(n != 1);\n`
    : `Project-Id-Version: ${project}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`;
  const lines = ['msgid ""', 'msgstr ""', ...headers.split('\n').filter(Boolean).map((line) => JSON.stringify(`${line}\n`)), ''];
  for (const message of messages) {
    if (message.context !== undefined) lines.push(`msgctxt ${JSON.stringify(message.context)}`);
    lines.push(`msgid ${JSON.stringify(message.id)}`);
    if (message.plural !== undefined) {
      lines.push(`msgid_plural ${JSON.stringify(message.plural)}`);
      message.translations.forEach((translation, index) => lines.push(`msgstr[${index}] ${JSON.stringify(translated ? translation : '')}`));
    } else lines.push(`msgstr ${JSON.stringify(translated ? message.translations[0] : '')}`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}
function moDocument(messages, locale, project, pluralForms) {
  const metadata = `Project-Id-Version: ${project}\nLanguage: ${locale}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: ${pluralForms}\n`;
  const entries = [['', metadata], ...messages.map((message) => [messageKey(message), message.translations.join('\0')])]; const originals = entries.map(([value]) => Buffer.from(value)); const translations = entries.map(([, value]) => Buffer.from(value));
  const table = 28; const originalsTable = table; const translationsTable = originalsTable + entries.length * 8; let offset = translationsTable + entries.length * 8;
  const originalOffsets = originals.map((value) => { const result = offset; offset += value.length + 1; return result; }); const translationOffsets = translations.map((value) => { const result = offset; offset += value.length + 1; return result; });
  const result = Buffer.alloc(offset); result.writeUInt32LE(0x950412de, 0); result.writeUInt32LE(entries.length, 8); result.writeUInt32LE(originalsTable, 12); result.writeUInt32LE(translationsTable, 16);
  originals.forEach((value, index) => { result.writeUInt32LE(value.length, originalsTable + index * 8); result.writeUInt32LE(originalOffsets[index], originalsTable + index * 8 + 4); value.copy(result, originalOffsets[index]); });
  translations.forEach((value, index) => { result.writeUInt32LE(value.length, translationsTable + index * 8); result.writeUInt32LE(translationOffsets[index], translationsTable + index * 8 + 4); value.copy(result, translationOffsets[index]); });
  return result;
}
function messageKey(message) { return gettextCatalogKey(message.id, message.plural, message.context); }
