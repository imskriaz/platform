import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const roots = [
  new URL('../../../../plugins/forms/src/browser/FormEditorWorkspace.tsx', import.meta.url),
  new URL('../notifications/NotificationsPage.tsx', import.meta.url),
  new URL('../../../../core/ui/src/field-schema-builder.tsx', import.meta.url),
  new URL('./AssetPickerDialog.tsx', import.meta.url),
  new URL('./DatabaseWorkspace.tsx', import.meta.url),
  new URL('./CustomiserWorkspace.tsx', import.meta.url),
  new URL('../../features/profile/ProfileFieldsWorkspace.tsx', import.meta.url),
  new URL('./UserEditorWorkspaces.tsx', import.meta.url),
  new URL('./PostTaxonomyPanels.tsx', import.meta.url),
];

const settingsFields = [
  new URL('./ManagedChannelConnectionDialog.tsx', import.meta.url),
  new URL('./NetworkSettingsWorkspace.tsx', import.meta.url),
  new URL('./NotificationDeliveryWorkspace.tsx', import.meta.url),
  new URL('./PermalinkSettingsWorkspace.tsx', import.meta.url),
  new URL('./SiteConfigurationFields.tsx', import.meta.url),
  new URL('./SiteRegionalSelects.tsx', import.meta.url),
  new URL('./SiteSettingsWorkspace.tsx', import.meta.url),
  new URL('./SiteURLAliasesEditor.tsx', import.meta.url),
];

test('application UI inherits Site corner roles instead of fixed local radius utilities', async () => {
  const styles = await readFile(new URL('../../app/globals.css', import.meta.url), 'utf8');
  assert.match(styles, /@layer theme, base, radix, components, utilities;/u);
  assert.match(styles, /@import '@radix-ui\/themes\/styles\.css' layer\(radix\);/u, 'Radix resets precede layout and hover utilities.');
  assert.match(styles, /:focus-visible:not\(:where\(\.radix-themes \*\)\) \{/u, 'Radix owns its native focus indicator.');
  assert.match(styles, /\.admin-shell \{\s*isolation: isolate;/u, 'Portaled dialogs must paint above the shell toolbar.');
  const directories = ['./', '../../../../core/ui/src/', '../../../../plugins/forms/src/browser/', '../../../../themes/twentytwentyfive/src/', '../../../../themes/community/src/'];
  const fixedRadius = /\brounded-(?:(?:[trblse]{1,2}-)?(?:none|sm|md|lg|xl|2xl|3xl)|\[\d[^\]]*\])(?=[\s"'`])/u;
  for (const directory of directories) {
    const base = new URL(directory, import.meta.url);
    for (const name of await readdir(base, { recursive: true })) {
      if (!name.endsWith('.tsx') || name.includes('.test.') || name === 'PdfExportPreview.tsx') continue;
      const source = await readFile(new URL(name.replaceAll('\\', '/'), base), 'utf8');
      const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const nativeShapes: Array<[number, number]> = [];
      const visit = (node: ts.Node) => {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const type = node.attributes.properties.find(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(file) === 'type');
          const nativeShape = ['input', 'Input'].includes(node.tagName.getText(file)) && type && ts.isJsxAttribute(type) && type.initializer && ts.isStringLiteral(type.initializer) && ['checkbox', 'radio'].includes(type.initializer.text);
          if (nativeShape) nativeShapes.push([node.getStart(file), node.end]);
          else {
            const classes = node.attributes.properties.find(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(file) === 'className');
            if (classes && ts.isJsxAttribute(classes) && classes.initializer && ts.isStringLiteral(classes.initializer)) assert.doesNotMatch(classes.initializer.text, /\brounded(?=\s|$)/u, `${directory}${name}: bare rounded is not a Site role`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
      let checked = source;
      for (const [start, end] of nativeShapes.sort((left, right) => right[0] - left[0])) checked = checked.slice(0, start) + checked.slice(end);
      assert.doesNotMatch(checked, fixedRadius, `${directory}${name}: use the owning Site radius role`);
    }
  }
});

test('feature code uses shared interaction primitives instead of local tab or accordion markup', async () => {
  const sources = await Promise.all(roots.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /role="tablist"/u);
    assert.doesNotMatch(source, /role="tabpanel"/u);
    assert.doesNotMatch(source, /<details|<summary/u);
  }
});

test('structured settings fields use the shared admin field renderer', async () => {
  const sources = await Promise.all(settingsFields.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.match(source, /AdminFormControl/u);
    assert.doesNotMatch(source, /<(?:input|textarea|select)\b/u);
  }
});
