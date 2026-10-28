import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const workspaceURL = new URL('./LanguageSettingsWorkspace.tsx', import.meta.url);
const languagesURL = new URL('./LanguagesWorkspace.tsx', import.meta.url);

test('provides tabbed language settings and active-language configuration', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /<TabsList aria-label=\{__\('Language settings sections'\)\}/u);
  for (const section of ['general', 'languages']) {
    assert.match(source, new RegExp(`<TabsTrigger value="${section}">`, 'u'));
    assert.match(source, new RegExp(`<TabsContent value="${section}">`, 'u'));
  }
  assert.doesNotMatch(source, /role="tablist"|role="tab"|function Tab\(/u);
  assert.doesNotMatch(source, /Add language/);
  assert.match(source, /useActiveLanguages/);
  assert.match(source, /language\.flag_emoji/);
  assert.match(source, /language\.locale === draft\.primary_locale/);
  assert.match(source, /languagePathField/);
  assert.match(source, /mt-3 grid min-w-0 grid-cols-12 gap-3/);
  assert.match(source, /replaceLanguagePath/);
  assert.match(source, /required: !primary/);
  assert.match(source, /LanguageConfigDialog/);
  assert.match(source, /LanguageManagementDialog/);
  assert.match(source, /onCloseAutoFocus/);
  assert.match(source, /returnFocusRef\.current/);
  assert.match(source, /Translate/);
  assert.match(source, /scopeType === 'site' && language\?\.effective_state === 'enabled'/);
  assert.match(source, /rememberAdminLanguage\(window\.localStorage, siteID, locale\)/);
  assert.match(source, /SiteLanguageSettings/);
  assert.match(source, /LanguageConfigurationFields/);
  assert.match(source, /\/admin\/posts\/categories/);
  assert.match(source, /\/admin\/posts\/tags/);
  assert.match(source, /Primary-language fallback; save to create this translation/);
  assert.match(source, /language_paths/);
});

test('keeps the primary language on the Site root and localizes the workspace', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /makePrimary \? '' : path/);
  assert.match(source, /normalizeLanguagePaths/);
  assert.match(source, /Primary language uses the Site root address/);
  assert.match(source, /useAdminTranslations/);
  assert.match(source, /localizeAdminField/);
  assert.match(source, /browser_locale_fallback/);
  assert.match(source, /Prefer browser language/);
});

test('opens the shared language management modal from each registry row', async () => {
  const source = await readFile(languagesURL, 'utf8');

  assert.match(source, /setSelectedLanguage\(language\)/);
  assert.match(source, /settingsTriggerRef\.current = event\.currentTarget/);
  assert.match(source, /LanguageManagementDialog/);
  assert.match(source, /Settings2/);
  assert.match(source, /aria-label=\{`\$\{__\('Settings'\)\}: \$\{language\.name\}`\}/);
});


test('language dialog keeps pending settings mounted and retains discard confirmation when switching sections', async () => {
  const source = await readFile(workspaceURL, 'utf8');
  const file = ts.createSourceFile('LanguageSettingsWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let selectTab: ts.VariableDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'selectTab') selectTab = node;
    ts.forEachChild(node, visit);
  };
  visit(file);
  const declaration = selectTab as ts.VariableDeclaration | undefined;
  assert.ok(declaration?.initializer);
  const javascript = ts.transpileModule(`return (${declaration.initializer.getText(file)});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [pending, dirty, accepted, expected] of [[true, false, true, false], [true, true, true, false], [false, true, false, false], [false, true, true, true], [false, false, false, true]]) {
    const selected: string[] = [];
    let confirmations = 0;
    const select = new Function('settingsPending', 'settingsDirty', 'window', 'discardMessage', 'setTab', javascript)(pending, dirty, { confirm() { confirmations++; return accepted; } }, 'Discard language draft?', (next: string) => selected.push(next));
    for (const next of ['settings', 'editor', 'unavailable']) {
      selected.length = 0;
      confirmations = 0;
      select(next);
      const valid = next !== 'unavailable';
      assert.deepEqual(selected, expected && valid ? [next] : []);
      assert.equal(confirmations, !pending && dirty && valid ? 1 : 0);
    }
  }
  assert.match(source, /<TabsTrigger value="settings" disabled=\{settingsPending\}>/u);
  assert.match(source, /<TabsTrigger value="editor" disabled=\{settingsPending\}>/u);
});
