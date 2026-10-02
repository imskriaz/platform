import assert from 'node:assert/strict';
import test from 'node:test';
import { gettext, InvalidMOError, ngettext, parseMO } from './index.ts';

test('parses UTF-8 GNU MO messages, context, and plural forms without evaluating code', () => {
  const catalog = parseMO(buildMO([
    ['', 'Content-Type: text/plain; charset=UTF-8\nPlural-Forms: nplurals=2; plural=(n != 1);\n'],
    ['Hello', 'হ্যালো'],
    ['button\u0004Save', 'সংরক্ষণ'],
    ['item\u0000items', 'আইটেম\u0000আইটেমসমূহ'],
    ['inventory\u0004entry\u0000entries', 'এন্ট্রি\u0000এন্ট্রিসমূহ'],
  ]));

  assert.equal(gettext(catalog, 'Hello'), 'হ্যালো');
  assert.equal(gettext(catalog, 'Save', 'button'), 'সংরক্ষণ');
  assert.equal(gettext(catalog, 'Missing'), 'Missing');
  assert.equal(ngettext(catalog, 'item', 'items', 1), 'আইটেম');
  assert.equal(ngettext(catalog, 'item', 'items', 3), 'আইটেমসমূহ');
  assert.equal(ngettext(catalog, 'entry', 'entries', 3, 'inventory'), 'এন্ট্রিসমূহ');
  assert.equal(catalog.pluralForms, 'nplurals=2; plural=(n != 1);');
});

test('rejects malformed tables, invalid UTF-8, and executable plural expressions', () => {
  assert.throws(() => parseMO(new Uint8Array(28)), InvalidMOError);
  const malformed = buildMO([['Hello', 'হ্যালো']]);
  new DataView(malformed.buffer).setUint32(12, malformed.byteLength, true);
  assert.throws(() => parseMO(malformed), InvalidMOError);
  assert.throws(() => parseMO(buildMO([
    ['', 'Content-Type: text/plain; charset=UTF-8\nPlural-Forms: nplurals=2; plural=process.exit(1);\n'],
  ])), InvalidMOError);
  assert.throws(() => parseMO(buildMO([
    ['', 'Content-Type: text/plain; charset=UTF-8\nPlural-Forms: nplurals=2; plural=(n != 1);\n'],
    ['item\u0000items', 'only-one-form'],
  ])), InvalidMOError);
});

test('overlapping MO string references cannot exceed the aggregate decoded text budget', () => {
  const content = buildMO([['a', 'x'.repeat(512)], ['b', ''], ['c', ''], ['d', '']]);
  const view = new DataView(content.buffer);
  const translations = view.getUint32(16, true);
  const offset = view.getUint32(translations + 4, true);
  for (let index = 0; index < 4; index++) {
    view.setUint32(translations + index * 8, 512, true);
    view.setUint32(translations + index * 8 + 4, offset, true);
  }
  assert.throws(() => parseMO(content, { maxBytes: content.byteLength }), /decoded text exceeds/u);
});

function buildMO(entries: readonly (readonly [string, string])[]): Uint8Array {
  const encoder = new TextEncoder();
  const sorted = [...entries].sort(([left], [right]) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
  const originals = sorted.map(([value]) => encoder.encode(value));
  const translations = sorted.map(([, value]) => encoder.encode(value));
  const headerSize = 28;
  const originalsTable = headerSize;
  const translationsTable = originalsTable + sorted.length * 8;
  let offset = translationsTable + sorted.length * 8;
  const originalOffsets = originals.map((value) => { const result = offset; offset += value.byteLength + 1; return result; });
  const translationOffsets = translations.map((value) => { const result = offset; offset += value.byteLength + 1; return result; });
  const content = new Uint8Array(offset);
  const view = new DataView(content.buffer);
  view.setUint32(0, 0x950412de, true);
  view.setUint32(8, sorted.length, true);
  view.setUint32(12, originalsTable, true);
  view.setUint32(16, translationsTable, true);
  originals.forEach((value, index) => {
    view.setUint32(originalsTable + index * 8, value.byteLength, true);
    view.setUint32(originalsTable + index * 8 + 4, originalOffsets[index]!, true);
    content.set(value, originalOffsets[index]);
  });
  translations.forEach((value, index) => {
    view.setUint32(translationsTable + index * 8, value.byteLength, true);
    view.setUint32(translationsTable + index * 8 + 4, translationOffsets[index]!, true);
    content.set(value, translationOffsets[index]);
  });
  return content;
}
