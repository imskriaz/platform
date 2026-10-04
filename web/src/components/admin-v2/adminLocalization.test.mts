import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const localizationURL = new URL('./adminLocalization.tsx', import.meta.url);
const banglaPOURL = new URL('../../../../languages/bangla/platform-bn.po', import.meta.url);
const shellURL = new URL('./AdminShell.tsx', import.meta.url);
const settingsFieldsURL = new URL('./settingsFieldDefinitions.ts', import.meta.url);
const messageTranslatorURL = new URL('../../lib/messageTranslator.ts', import.meta.url);

test('loads a parsed Gettext catalog and retains safe interpolation', async () => {
  const source = await readFile(localizationURL, 'utf8');
  const translatorSource = await readFile(messageTranslatorURL, 'utf8');
  const catalog = await readFile(banglaPOURL, 'utf8');

  assert.doesNotMatch(source, /banglaMessages|adminMessageCatalogs/);
  assert.match(catalog, /msgid "Dashboard"\r?\nmsgstr "ড্যাশবোর্ড"/);
  assert.match(catalog, /msgid "General Settings"\r?\nmsgstr "সাধারণ সেটিংস"/);
  assert.match(catalog, /msgid "Language addresses"\r?\nmsgstr "ভাষার ঠিকানা"/);
  assert.match(catalog, /msgid "Upload files"\r?\nmsgstr "ফাইল আপলোড করুন"/);
  assert.match(source, /messageTranslator\(catalog\)/);
  assert.match(translatorSource, /function interpolate/);
});

test('sets the selected admin locale on the shared shell and provider', async () => {
  const source = await readFile(shellURL, 'utf8');

  assert.match(source, /const adminLocale = activeLanguage\?\.locale \?\?/);
  assert.match(source, /useLanguageCatalog\(adminLocale/);
  assert.match(source, /<AdminLocalizationProvider locale=\{adminLocale\} catalog=\{catalog\}>/);
  assert.match(source, /document\.documentElement\.lang = adminLocale/);
  assert.match(source, /<div lang=\{adminLocale\}/);
  assert.match(source, /__\(activeLanguage\?\.name \?\? 'Languages'\)/);
});

test('covers every direct administration translation call in the Bangla catalog', async () => {
  const catalogKeys = banglaCatalogKeys(await readFile(banglaPOURL, 'utf8'));
  const files = await sourceFiles(new URL('./', import.meta.url));
  files.push(...await sourceFiles(new URL('../../features/', import.meta.url)));
  const missing = new Set<string>();

  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const parsed = ts.createSourceFile(file.pathname, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    collectTranslationMessages(parsed, (message) => {
      if (!catalogKeys.has(message)) missing.add(message);
    });
  }

  assert.deepEqual([...missing].sort(), []);
});

test('covers shared administration field labels and guidance in the Bangla catalog', async () => {
  const catalogKeys = banglaCatalogKeys(await readFile(banglaPOURL, 'utf8'));
  const source = await readFile(settingsFieldsURL, 'utf8');
  const parsed = ts.createSourceFile('settingsFieldDefinitions.ts', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const messages = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (['field', 'selectField', 'choiceField'].includes(name)) {
        for (const index of name === 'field' ? [1, 6] : [1, 3]) {
          const argument = node.arguments[index];
          if (argument && ts.isStringLiteral(argument) && argument.text) messages.add(argument.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);

  assert.deepEqual([...messages].filter((message) => !catalogKeys.has(message)).sort(), []);
});

async function sourceFiles(directory: URL): Promise<URL[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: URL[] = [];
  for (const entry of entries) {
    const url = new URL(entry.name, directory);
    if (entry.isDirectory()) files.push(...await sourceFiles(new URL(`${entry.name}/`, directory)));
    else if (entry.name.endsWith('.tsx')) files.push(url);
  }
  return files;
}

function banglaCatalogKeys(source: string): Set<string> {
  const keys = new Set<string>();
  for (const match of source.matchAll(/^msgid (".*")$/gmu)) {
    const value = JSON.parse(match[1]!) as unknown;
    if (typeof value === 'string' && value) keys.add(value);
  }
  return keys;
}

function collectTranslationMessages(node: ts.Node, add: (message: string) => void): void {
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === '__' && node.arguments[0]) {
    collectStrings(node.arguments[0], add);
  }
  ts.forEachChild(node, (child) => collectTranslationMessages(child, add));
}

function collectStrings(node: ts.Node, add: (message: string) => void): void {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    if (node.text) add(node.text);
    return;
  }
  if (ts.isParenthesizedExpression(node)) {
    collectStrings(node.expression, add);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collectStrings(node.whenTrue, add);
    collectStrings(node.whenFalse, add);
  }
}
