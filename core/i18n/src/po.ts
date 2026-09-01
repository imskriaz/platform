import { compileGettextPluralForms, parseMO, type GettextCatalog } from './mo.ts';

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_MESSAGES = 100_000;
const DEFAULT_MAX_STRING_BYTES = 1024 * 1024;
const TEXT_DOMAIN = /^[a-z][a-z0-9-]{0,63}$/u;
const LOCALE = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;

export type GettextPOMessage = Readonly<{
  context?: string;
  id: string;
  plural?: string;
  translations: readonly string[];
}>;

export type GettextPOCatalog = Readonly<{
  headers: ReadonlyMap<string, string>;
  messages: readonly GettextPOMessage[];
  pluralForms: string;
  nplurals: number;
}>;

export type GettextCatalogManifest = Readonly<{
  locale: string;
  textDomain: string;
  templateEntry: string;
  sourceEntry: string;
  translationEntry: string;
}>;

export type ValidatedGettextCatalogSet = Readonly<{
  locale: string;
  textDomain: string;
  pluralForms: string;
  messages: ReadonlyMap<string, readonly string[]>;
}>;

export class InvalidPOError extends Error {}
export class InvalidGettextCatalogSetError extends Error {}

export function gettextCatalogKey(message: string, plural?: string, context?: string): string {
  return `${context === undefined ? '' : `${context}\u0004`}${message}${plural === undefined ? '' : `\u0000${plural}`}`;
}

export function gettextDomainKey(textDomain: string, catalogKey: string): string {
  if (!TEXT_DOMAIN.test(textDomain)) throw new Error('The Gettext text domain is invalid.');
  return JSON.stringify([textDomain, catalogKey]);
}

export function parseGettextPO(
  source: string,
  options: Readonly<{ maxBytes?: number; maxMessages?: number; maxStringBytes?: number; template?: boolean }> = {},
): GettextPOCatalog {
  if (typeof source !== 'string' || Buffer.byteLength(source) > (options.maxBytes ?? DEFAULT_MAX_BYTES)) {
    return invalidPO('The PO file size is invalid.');
  }
  const maxMessages = options.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const maxStringBytes = options.maxStringBytes ?? DEFAULT_MAX_STRING_BYTES;
  const result: GettextPOMessage[] = [];
  let headers: ReadonlyMap<string, string> = new Map();
  for (const block of source.replaceAll('\r\n', '\n').split(/\n{2,}/u)) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean).filter((line) => !line.startsWith('#'));
    if (!lines.length) continue;
    const fields = new Map<string, string>();
    let current: string | undefined;
    for (const line of lines) {
      const field = /^(msgctxt|msgid_plural|msgid|msgstr(?:\[([0-9]+)\])?)\s+(.+)$/u.exec(line);
      if (field) {
        current = field[1]!;
        if (fields.has(current) || !/^"(?:[^"\\]|\\.)*"$/u.test(field[3]!)) invalidPO('PO entries contain invalid or duplicate fields.');
        fields.set(current, parseQuoted(field[3]!));
        continue;
      }
      if (!current || !/^"(?:[^"\\]|\\.)*"$/u.test(line)) invalidPO('PO entries contain an invalid field.');
      fields.set(current, `${fields.get(current) ?? ''}${parseQuoted(line)}`);
    }
    const id = fields.get('msgid');
    if (id === '') {
      const metadata = fields.get('msgstr');
      if (typeof metadata !== 'string' || headers.size) invalidPO('PO metadata is invalid.');
      headers = parseMetadata(metadata);
      continue;
    }
    if (typeof id !== 'string' || !validMessagePart(id, maxStringBytes)) invalidPO('PO entries must contain a valid msgid.');
    const context = fields.get('msgctxt');
    if (context !== undefined && !validMessagePart(context, maxStringBytes)) invalidPO('PO contexts must be valid non-empty strings.');
    const plural = fields.get('msgid_plural');
    if (plural !== undefined && !validMessagePart(plural, maxStringBytes)) invalidPO('PO plural entries must contain a valid msgid_plural.');
    const indexedTranslations = [...fields.entries()].filter(([key]) => /^msgstr\[[0-9]+\]$/u.test(key));
    if (plural === undefined && (indexedTranslations.length || !fields.has('msgstr'))) invalidPO('Singular PO entries must use msgstr.');
    if (plural !== undefined && (fields.has('msgstr') || !indexedTranslations.length)) invalidPO('Plural PO entries must use indexed msgstr fields.');
    indexedTranslations.sort(([left], [right]) => Number(left.match(/[0-9]+/u)?.[0]) - Number(right.match(/[0-9]+/u)?.[0]));
    if (plural !== undefined && indexedTranslations.some(([key], index) => key !== `msgstr[${index}]`)) invalidPO('Plural PO translations must use contiguous indexes.');
    const translations = plural === undefined ? [fields.get('msgstr')] : indexedTranslations.map(([, value]) => value);
    if (!translations.length || translations.some((value) => typeof value !== 'string' || Buffer.byteLength(value) > maxStringBytes || value.includes('\u0000'))) {
      invalidPO('PO entries must contain valid translations.');
    }
    result.push(Object.freeze({
      ...(context === undefined ? {} : { context }), id,
      ...(plural === undefined ? {} : { plural }),
      translations: Object.freeze(translations as string[]),
    }));
    if (result.length > maxMessages) invalidPO('The PO file contains too many messages.');
  }
  result.sort((left, right) => Buffer.compare(Buffer.from(gettextCatalogKey(left.id, left.plural, left.context)), Buffer.from(gettextCatalogKey(right.id, right.plural, right.context))));
  if (new Set(result.map((message) => gettextCatalogKey(message.id, message.plural, message.context))).size !== result.length) {
    invalidPO('PO entries contain duplicate message identities.');
  }
  const declaredPluralForms = headers.get('plural-forms');
  const inferredPluralCount = result.find((message) => message.plural !== undefined)?.translations.length ?? 2;
  const pluralForms = declaredPluralForms ?? `nplurals=${inferredPluralCount}; plural=(n != 1);`;
  if (!options.template && result.some((message) => message.plural !== undefined) && !declaredPluralForms) {
    invalidPO('PO plural entries require Plural-Forms metadata.');
  }
  const plural = compileGettextPluralForms(pluralForms);
  if (result.some((message) => message.plural === undefined ? message.translations.length !== 1 : message.translations.length !== plural.nplurals)) {
    invalidPO('PO translation form counts do not match Plural-Forms metadata.');
  }
  return Object.freeze({ headers, messages: Object.freeze(result), pluralForms, nplurals: plural.nplurals });
}

export function validateGettextCatalogSet(input: Readonly<{
  manifest: GettextCatalogManifest;
  pot: string;
  po: string;
  mo: Uint8Array;
}>): ValidatedGettextCatalogSet {
  const { manifest } = input;
  if (!TEXT_DOMAIN.test(manifest.textDomain) || !LOCALE.test(manifest.locale)
    || manifest.templateEntry !== `${manifest.textDomain}.pot`
    || manifest.sourceEntry !== `${manifest.textDomain}-${manifest.locale}.po`
    || manifest.translationEntry !== `${manifest.textDomain}-${manifest.locale}.mo`) {
    return invalidSet('The Gettext manifest catalog identity is invalid.');
  }
  try {
    const template = parseGettextPO(input.pot, { template: true });
    const source = parseGettextPO(input.po);
    const compiled = parseMO(input.mo);
    if (source.headers.get('language') !== manifest.locale || compiled.headers.get('language') !== manifest.locale) {
      invalidSet('The Gettext catalog locale does not match its manifest.');
    }
    if (source.pluralForms !== compiled.pluralForms) invalidSet('The PO and MO plural rules differ.');
    const templateShapes = shapeMap(template.messages);
    const sourceShapes = shapeMap(source.messages);
    if (!sameKeys(templateShapes, sourceShapes)) invalidSet('The POT and PO message identities differ.');
    const sourceMessages = new Map(source.messages.map((message) => [
      gettextCatalogKey(message.id, message.plural, message.context), message.translations,
    ]));
    if (!sameCatalog(sourceMessages, compiled)) invalidSet('The PO and MO message catalogs differ.');
    return Object.freeze({
      locale: manifest.locale,
      textDomain: manifest.textDomain,
      pluralForms: compiled.pluralForms,
      messages: new Map([...compiled.messages].map(([key, translations]) => [
        gettextDomainKey(manifest.textDomain, key), Object.freeze([...translations]),
      ])),
    });
  } catch (error) {
    if (error instanceof InvalidGettextCatalogSetError) throw error;
    throw new InvalidGettextCatalogSetError('The Gettext catalog set is invalid.', { cause: error });
  }
}

function shapeMap(messages: readonly GettextPOMessage[]): ReadonlyMap<string, number> {
  return new Map(messages.map((message) => [gettextCatalogKey(message.id, message.plural, message.context), message.plural === undefined ? 1 : message.translations.length]));
}
function sameKeys(left: ReadonlyMap<string, number>, right: ReadonlyMap<string, number>): boolean {
  return left.size === right.size && [...left].every(([key, forms]) => right.get(key) === forms);
}
function sameCatalog(source: ReadonlyMap<string, readonly string[]>, compiled: GettextCatalog): boolean {
  return source.size === compiled.messages.size && [...source].every(([key, translations]) => {
    const output = compiled.messages.get(key);
    return output?.length === translations.length && output.every((value, index) => value === translations[index]);
  });
}
function validMessagePart(value: string, maximum: number): boolean {
  return Boolean(value) && Buffer.byteLength(value) <= maximum && !/[\u0000\u0004]/u.test(value);
}
function parseQuoted(value: string): string {
  try { return JSON.parse(value) as string; } catch { return invalidPO('PO entries contain invalid quoted strings.'); }
}
function parseMetadata(value: string): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  for (const line of value.split('\n')) {
    if (!line) continue;
    const separator = line.indexOf(':');
    const key = line.slice(0, separator).trim().toLocaleLowerCase('en-US');
    if (separator <= 0 || !/^[a-z][a-z0-9-]*$/u.test(key) || result.has(key)) invalidPO('PO metadata is invalid.');
    result.set(key, line.slice(separator + 1).trim());
  }
  return result;
}
function invalidPO(message: string): never { throw new InvalidPOError(message); }
function invalidSet(message: string): never { throw new InvalidGettextCatalogSetError(message); }
