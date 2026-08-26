import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseMO, gettext, ngettext } from '../src/mo.ts';

const run = promisify(execFile);

test('Gettext generation preserves PO context and plural entries', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'alumnicommons-i18n-'));
  try {
    const po = path.join(root, 'catalog.po');
    const mo = path.join(root, 'catalog.mo');
    const pot = path.join(root, 'catalog.pot');
    await writeFile(po, [
      'msgid ""', 'msgstr ""', '"Language: xx\\n"', '"Plural-Forms: nplurals=3; plural=(n == 1 ? 0 : n == 2 ? 1 : 2);\\n"', '',
      'msgctxt "button"', 'msgid "Save"', 'msgstr "Store"', '',
      'msgid "item"', 'msgid_plural "items"', 'msgstr[0] "one thing"', 'msgstr[1] "two things"', 'msgstr[2] "many things"', '',
    ].join('\n'));
    const script = fileURLToPath(new URL('./generate-gettext.mjs', import.meta.url));
    await run(process.execPath, [script, '--po', po, '--pot', pot, '--mo', mo, '--locale', 'xx']);
    const catalog = parseMO(await readFile(mo));
    assert.equal(gettext(catalog, 'Save', 'button'), 'Store');
    assert.equal(ngettext(catalog, 'item', 'items', 1), 'one thing');
    assert.equal(ngettext(catalog, 'item', 'items', 2), 'two things');
    assert.equal(ngettext(catalog, 'item', 'items', 3), 'many things');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
