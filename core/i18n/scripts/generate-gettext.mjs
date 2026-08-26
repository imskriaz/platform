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
const poPath = requiredPath('po');
const potPath = requiredPath('pot');
const moPath = requiredPath('mo');
const locale = requiredValue('locale');
const project = args.get('project') ?? 'AlumniCommons 1.0.0';
if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new Error('--locale must be a canonical locale.');
if (!project || project.length > 160 || /[\r\n\0]/u.test(project)) throw new Error('--project is invalid.');
const catalog = parsePO(await fs.readFile(poPath, 'utf8'));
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
function parsePO(source) {
  const result = [];
  let pluralForms;
  for (const block of source.replaceAll('\r\n', '\n').split(/\n{2,}/u)) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean).filter((line) => !line.startsWith('#'));
    if (!lines.length) continue;
    const fields = new Map();
    let current;
    for (const line of lines) {
      const field = /^(msgctxt|msgid_plural|msgid|msgstr(?:\[([0-9]+)\])?)\s+(.+)$/u.exec(line);
      if (field) {
        current = field[1];
        if (fields.has(current)) throw new Error('PO entries contain duplicate fields.');
        if (!/^"(?:[^"\\]|\\.)*"$/u.test(field[3])) throw new Error('PO entries must use valid quoted strings.');
        fields.set(current, JSON.parse(field[3]));
        continue;
      }
      if (!current || !/^"(?:[^"\\]|\\.)*"$/u.test(line)) throw new Error('PO entries contain an invalid field.');
      fields.set(current, `${fields.get(current) ?? ''}${JSON.parse(line)}`);
    }
    const id = fields.get('msgid');
    if (id === '') {
      const metadata = fields.get('msgstr');
      if (typeof metadata !== 'string') throw new Error('PO metadata is invalid.');
      pluralForms = metadata.split('\n').find((line) => /^Plural-Forms:/iu.test(line))?.slice('Plural-Forms:'.length).trim();
      continue;
    }
    if (typeof id !== 'string' || !id) throw new Error('PO entries must contain a msgid.');
    const context = fields.get('msgctxt');
    if (context !== undefined && (typeof context !== 'string' || !context)) throw new Error('PO contexts must be non-empty strings.');
    const plural = fields.get('msgid_plural');
    if (plural !== undefined && (typeof plural !== 'string' || !plural)) throw new Error('PO plural entries must contain msgid_plural.');
    const indexedTranslations = [...fields.entries()].filter(([key]) => /^msgstr\[[0-9]+\]$/u.test(key));
    if (plural === undefined && (indexedTranslations.length || !fields.has('msgstr'))) throw new Error('Singular PO entries must use msgstr.');
    if (plural !== undefined && (fields.has('msgstr') || !indexedTranslations.length)) throw new Error('Plural PO entries must use indexed msgstr fields.');
    indexedTranslations.sort(([left], [right]) => Number(left.match(/[0-9]+/)?.[0]) - Number(right.match(/[0-9]+/)?.[0]));
    if (plural !== undefined && indexedTranslations.some(([key], index) => key !== `msgstr[${index}]`)) throw new Error('Plural PO translations must use contiguous indexes.');
    const translations = plural === undefined ? [fields.get('msgstr')] : indexedTranslations.map(([, value]) => value);
    if (!translations.length || translations.some((value) => typeof value !== 'string')) throw new Error('PO entries must contain valid translations.');
    result.push({ context, id, plural, translations });
  }
  result.sort((left, right) => Buffer.compare(Buffer.from(messageKey(left)), Buffer.from(messageKey(right))));
  if (new Set(result.map(messageKey)).size !== result.length) throw new Error('PO entries contain duplicate msgids.');
  const pluralCounts = new Set(result.filter((message) => message.plural !== undefined).map((message) => message.translations.length));
  if (pluralCounts.size > 1) throw new Error('PO plural entries must use one catalog-wide translation count.');
  const pluralCount = pluralCounts.values().next().value;
  if (pluralCount !== undefined) {
    const declaredCount = /(?:^|;)\s*nplurals\s*=\s*([1-9][0-9]?)\s*(?:;|$)/iu.exec(pluralForms ?? '')?.[1];
    if (!declaredCount || Number(declaredCount) !== pluralCount || !/(?:^|;)\s*plural\s*=\s*[^;]+\s*;/iu.test(pluralForms ?? '')) throw new Error('PO Plural-Forms metadata does not match its translations.');
  }
  return { messages: result, pluralForms: pluralForms ?? 'nplurals=2; plural=(n != 1);' };
}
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
function messageKey(message) { return message.context ? `${message.context}\u0004${message.id}${message.plural === undefined ? '' : `\u0000${message.plural}`}` : `${message.id}${message.plural === undefined ? '' : `\u0000${message.plural}`}`; }
