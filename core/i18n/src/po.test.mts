import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  gettextDomainKey,
  InvalidGettextCatalogSetError,
  InvalidPOError,
  parseGettextPO,
  validateGettextCatalogSet,
} from './index.ts';

test('parses bounded PO semantics and rejects separator-based message collisions', () => {
  const catalog = parseGettextPO(`msgid ""
msgstr ""
"Language: bn\\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\\n"

msgctxt "button"
msgid "Save"
msgstr "সংরক্ষণ"

msgid "One item"
msgid_plural "Items"
msgstr[0] "একটি"
msgstr[1] "অনেক"
`);
  assert.equal(catalog.headers.get('language'), 'bn');
  assert.equal(catalog.messages.length, 2);
  assert.equal(catalog.nplurals, 2);
  assert.throws(() => parseGettextPO('msgid "bad\\u0004context"\nmsgstr "value"\n'), InvalidPOError);
  assert.throws(() => parseGettextPO('msgid "One"\nmsgid_plural "Many"\nmsgstr[0] "One"\nmsgstr[1] "Many"\n'), InvalidPOError);
});

test('cross-checks POT, PO, and MO content and scopes runtime keys by text domain', async () => {
  const root = new URL('../../../languages/bangla/', import.meta.url);
  const [pot, po, mo] = await Promise.all([
    readFile(new URL('platform.pot', root), 'utf8'),
    readFile(new URL('platform-bn.po', root), 'utf8'),
    readFile(new URL('platform-bn.mo', root)),
  ]);
  const catalog = validateGettextCatalogSet({
    manifest: {
      locale: 'bn', textDomain: 'platform', templateEntry: 'platform.pot',
      sourceEntry: 'platform-bn.po', translationEntry: 'platform-bn.mo',
    },
    pot, po, mo,
  });
  assert.deepEqual(catalog.messages.get(gettextDomainKey('platform', 'Dashboard')), ['ড্যাশবোর্ড']);
  assert.throws(() => validateGettextCatalogSet({
    manifest: {
      locale: 'fr', textDomain: 'platform', templateEntry: 'platform.pot',
      sourceEntry: 'platform-fr.po', translationEntry: 'platform-fr.mo',
    },
    pot, po, mo,
  }), InvalidGettextCatalogSetError);
});
