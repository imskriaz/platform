import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { conditionOperators, fieldRenderTypes, fieldSettingPaths, fieldTypes, fieldSubmissionLimits, addFieldPreset, addPage, createFieldSchemaDocument, type FieldDefinition } from '@platform/field';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = await readFile(new URL('./field-schema-builder.tsx', import.meta.url), 'utf8');

test('provides the compact shared builder and modal settings contract', () => {
  for (const label of ['General', 'Display', 'Input', 'Suggestions', 'Conditions']) {
    assert.match(source, new RegExp(`label: '${label}'`));
  }
  assert.match(source, /<Tabs/);
  assert.match(source, /<TabsList/);
  assert.match(source, /<TabsTrigger/);
  assert.match(source, /<TabsContent/);
  assert.doesNotMatch(source, /role="tablist"/);
  assert.match(source, /aria-label=\{translate\('Field library'\)\}/);
  assert.match(source, /translate\('Add fields'\)/);
  assert.match(source, /translate\('Recent fields'\)/);
  assert.match(source, /recentFieldKeys/);
  assert.match(source, /onRecentFieldKey/);
  assert.match(source, /favoriteFieldKeys/);
  assert.match(source, /onToggleFavorite/);
  assert.match(source, /placeholder=\{translate\('Search fields'\)\}/);
  assert.match(source, /field\.available !== false/);
  for (const category of ['Basic information', 'Text', 'Numbers', 'Choices', 'Date and time', 'Uploads', 'Advanced']) {
    assert.match(source, new RegExp(`label: '${category}'`));
  }
  for (const fieldType of fieldTypes) {
    assert.match(source, new RegExp(`type: '${fieldType}'`));
  }
  assert.match(source, /translate\('Layout'\)/);
  assert.match(source, /aria-label=\{translate\('\{label\} pages'\)\.replace\('\{label\}', schemaLabel\)\}/);
  assert.match(source, /<TabsContent key=\{group\.key\} value=\{group\.key\} className=/);
  assert.match(source, /aria-label=\{translate\('Page tabs'\)\}/);
  assert.doesNotMatch(source, />Pages<\/span>/);
  assert.doesNotMatch(source, />\{schemaLabel\} builder<\/h2>/);
  assert.doesNotMatch(source, /Choose an element, then select it on the canvas to edit/);
  assert.doesNotMatch(source, /max-w-7xl/);
  assert.match(source, /showPageNavigation = true/);
  assert.match(source, /onActivePageChange\?\.\(pageKey\)/);
  for (const field of ['Currency', 'Percentage', 'Calculated', 'Rating', 'Opinion scale', 'Consent', 'Time', 'Month', 'Image upload', 'Signature']) {
    assert.match(source, new RegExp(`label: '${field}'`));
  }
  assert.match(source, /aria-label=\{translate\('Add page'\)\}/);
  assert.match(source, /translate\('Add empty page'\)/);
  assert.match(source, /translate\('Add field or container'\)/);
  assert.match(source, /presentation="dialog"/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /label=\{translate\('Container'\)\}/);
  assert.doesNotMatch(source, /label=\{translate\('Page'\)\}/);
  assert.doesNotMatch(source, /field-library-grid/);
  assert.doesNotMatch(source, /onApplyColumns/);
  assert.match(source, /label=\{translate\('Field columns'\)\}/);
  assert.match(source, /label=\{translate\('Grid width'\)\}/);
  assert.match(source, /translate\('Custom widths'\)/);
  assert.match(source, /<Dialog open=\{Boolean\(settingsDraft\)\}/);
  assert.match(source, /latestDefinition\.current = definition/);
  assert.match(source, /addPage\(latestDefinition\.current\)/);
  assert.match(source, /translate\('Cancel'\)/);
  assert.match(source, /translate\('Apply'\)/);
  assert.match(source, /draggable/);
  assert.match(source, /onPointerDown=\{\(event\) => onPointerStart/);
  assert.match(source, /onPointerMove=\{onPointerMove\}/);
  assert.match(source, /onPointerUp=\{onPointerEnd\}/);
  assert.match(source, /setPointerCapture\(event\.pointerId\)/);
  assert.match(source, /elementFromPoint\(event\.clientX, event\.clientY\)/);
  assert.match(source, /data-layout-grid/);
  assert.match(source, /data-field-key=\{field\.key\}/);
  assert.doesNotMatch(source, /Make \$\{field\.general\.label\} (narrower|wider)/);
  assert.match(source, /selection\.key === field\.key && <FieldResizeHandle/);
  assert.match(source, /translate\('Duplicate \{label\}'\)\.replace\('\{label\}', field\.general\.label\)/);
  assert.match(source, /translate\('Settings for \{label\}'\)\.replace\('\{label\}', field\.general\.label\)/);
  assert.match(source, /translate\('Delete \{label\}'\)\.replace\('\{label\}', field\.general\.label\)/);
  assert.match(source, /onDuplicateField=\{duplicateFieldElement\}/);
  assert.match(source, /onRemoveField=\{removeFieldElement\}/);
  assert.match(source, /Repeat this field/);
  assert.match(source, /Repeat this container/);
  assert.match(source, /Pages define navigation steps and cannot repeat/);
  assert.doesNotMatch(source, /xl:grid-cols-\[230px/);
  assert.match(source, /function FieldPreviewControl/);
  assert.match(source, /aria-label=\{translate\('Page settings'\)\}/);
  assert.match(source, /field\.field_type === 'radio'/);
  assert.match(source, /field\.field_type === 'checkbox'/);
  assert.match(source, /field\.field_type === 'toggle'/);
  assert.match(source, /field\.field_type === 'file'/);
  assert.match(source, /Auto-fill mapped fields/);
  assert.match(source, /Add audience rule/);
  assert.match(source, /Add action/);
  assert.match(source, /cursor-ew-resize/);
  assert.match(source, /onLostPointerCapture: cancel/);
  assert.match(source, /aria-orientation="horizontal"/);
  assert.match(source, /setPointerCapture\(event\.pointerId\)/);
  assert.match(source, /aria-valuenow/);
  assert.doesNotMatch(source, /type="range"/);
});

test('keeps every audience rule removable and independently labelled', () => {
  assert.match(source, /const id = useId\(\)/);
  assert.match(source, /htmlFor=\{audienceId\}/);
  assert.match(source, /htmlFor=\{accessId\}/);
  assert.match(source, /htmlFor=\{valuesId\}/);
  for (const message of ['Audience for rule', 'Access for rule', 'Values for rule', 'Remove audience rule']) {
    assert.ok(source.includes(`aria-label={translate('${message} {number}').replace('{number}', String(ruleNumber))}`));
  }
  assert.match(source, /Remove audience rule/);
  assert.match(source, /min-h-11[\s\S]*sm:min-h-10/);
});

test('changing an audience type clears incompatible values without mutating sibling rules', async () => {
  const helpers = await audienceRuleHelpers();
  const rules = [
    { audience: 'role', values: ['admin'], access: 'hidden' },
    { audience: 'member_type', values: ['alumni'], access: 'read_only' },
  ] as const;

  const changed = helpers.audienceRulesWithType(rules, 0, 'user_membership');

  assert.deepEqual(changed, [
    { audience: 'user_membership', values: [], access: 'hidden' },
    rules[1],
  ]);
  assert.deepEqual(rules[0].values, ['admin']);
});

test('removing an audience rule preserves the remaining rule order and source array', async () => {
  const helpers = await audienceRuleHelpers();
  const rules = [
    { audience: 'role', values: ['user'], access: 'editable' },
    { audience: 'member_type', values: ['alumni'], access: 'read_only' },
    { audience: 'user_membership', values: ['premium'], access: 'hidden' },
  ] as const;

  const remaining = helpers.audienceRulesWithout(rules, 1);

  assert.deepEqual(remaining, [rules[0], rules[2]]);
  assert.equal(rules.length, 3);
});

test('parses audience values while preserving local typing and canonicalizes on blur', async () => {
  const helpers = await audienceRuleHelpers();
  assert.deepEqual(helpers.audienceValues('user, admin, user,  custom.member '), [
    'user', 'admin', 'custom.member',
  ]);
  assert.match(source, /const nextText = event\.target\.value[\s\S]*onValuesChange\(nextValues\)/);
  assert.match(source, /onBlur=\{\(\) => \{[\s\S]*setValuesText\(nextCanonical\)[\s\S]*onValuesChange\(nextValues\)/);
  assert.match(source, /aria-describedby=\{valuesHintId\}/);
  assert.match(source, /Separate multiple values with commas\./);
  assert.match(source, /requestAnimationFrame\(\(\) => addAudienceRuleRef\.current\?\.focus\(\)\)/);
});

test('keeps raw database access outside the builder contract', () => {
  assert.match(source, /Approved provider/);
  assert.match(source, /raw database access is never accepted here/);
  assert.doesNotMatch(source, /Select Table/);
});

test('Core builder accepts controlled schema and translation without web or Forms imports', () => {
  assert.match(source, /definition: FieldSchemaDefinition/u);
  assert.match(source, /onChange: \(definition: FieldSchemaDefinition\) => void/u);
  assert.match(source, /translate\?: \(message: string\) => string/u);
  assert.doesNotMatch(source, /from ['"]@\/|useAdminTranslations|fetch\(|localStorage|sessionStorage/u);
});

test('static builder copy is extracted as translation literals and preserves authored values', () => {
  const file = ts.createSourceFile('FieldSchemaBuilder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const untranslated: string[] = [];
  const attributes = new Set(['label', 'hint', 'placeholder', 'title', 'aria-label']);
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && /[a-z]/iu.test(node.text)) untranslated.push(node.text.trim());
    if (ts.isJsxAttribute(node) && attributes.has(node.name.getText(file)) && node.initializer && ts.isStringLiteral(node.initializer)) untranslated.push(node.initializer.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.deepEqual(untranslated, []);
  assert.doesNotMatch(source, /humanize\(/u);
  assert.match(source, /FieldTranslationContext\.Provider value=\{props\.translate \?\? inheritedTranslate\}/u);
  assert.match(source, /\$\{staticLabel\(category\.label, translate\)\} \$\{staticLabel\(field\.label, translate\)\}/u);
  assert.doesNotMatch(source, /translate\((?:field\.general|group\.|option\.label|entry\.label)/u);
  assert.match(source, /onClick=\{\(\) => addField\(field\)\}/u);
  assert.match(source, /field\.type, field\.label, field\.preset\);/u);
});

test('sentinel translation reaches enum labels and previews without translating authored text', () => {
  const translate = (message: string) => `translated:${message}`;
  const helpers = previewHelpers(translate);
  for (const value of [...fieldTypes, ...fieldRenderTypes, ...conditionOperators, ...fieldSettingPaths, 'custom', 'entries', 'query', 'database', 'delegate', 'General', 'Date and time', 'Searchable multiselect']) {
    assert.ok(helpers.staticLabel(value, translate).startsWith('translated:'), value);
  }
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'translation-test' }), revision: 'A'.repeat(43) });
  const checkbox = addFieldPreset(page.schema, page.groupKey, 'checkbox', 'Authored sector', 'searchable_multiselect');
  const field = checkbox.schema.groups[0]!.fields[0]!;
  field.options = { type: 'entries', entries: [{ value: 'developer', label: 'Authored developer' }] };
  const before = JSON.stringify(field);
  const checklist = renderToStaticMarkup(React.createElement(helpers.FieldPreviewControl, { field }));
  assert.match(checklist, /translated:Search options/u);
  assert.match(checklist, /Authored developer/u);
  assert.doesNotMatch(checklist, /translated:Authored/u);
  assert.equal(JSON.stringify(field), before);
  const text = { ...field, field_type: 'text' as const, general: { ...field.general, render_type: 'text_input' as const, placeholder: 'Authored placeholder' } };
  const textHtml = renderToStaticMarkup(React.createElement(helpers.FieldPreviewControl, { field: text }));
  assert.match(textHtml, /Authored placeholder/u);
  assert.doesNotMatch(textHtml, /translated:Authored/u);
  const month = addFieldPreset(page.schema, page.groupKey, 'month', 'Authored month', 'month');
  const monthHtml = renderToStaticMarkup(React.createElement(helpers.FieldPreviewControl, { field: month.schema.groups[0]!.fields[0]! }));
  assert.match(monthHtml, /type="month"/u);
  assert.match(monthHtml, /disabled=""/u);
});

test('month default editor uses the canonical native bounds and preserves month strings', () => {
  const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'DefaultValueEditor');
  assert.ok(declaration);
  const javascript = ts.transpileModule(`${declaration.getText(file)}\nreturn DefaultValueEditor;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => React.createElement('input', props);
  const Control = ({ children }: { children: React.ReactNode }) => children;
  const Editor = new Function('React', 'useFieldTranslation', 'ValueSourceEditor', 'Control', 'Input', 'fieldSubmissionLimits', 'parseImpactValue', javascript)(React, () => (message: string) => message, () => null, Control, Input, fieldSubmissionLimits, Number);
  let next: unknown;
  const props = { fieldType: 'month', value: { type: 'custom', value: '0099-12' }, onChange: (value: unknown) => { next = value; } };
  const html = renderToStaticMarkup(React.createElement(Editor, props));
  assert.match(html, /type="month"/u);
  assert.match(html, /min="0001-01"/u);
  assert.match(html, /max="9999-12"/u);
  assert.match(html, /value="0099-12"/u);
  const tree = Editor(props);
  tree.props.children[1].props.children.props.onChange({ target: { value: '2026-10' } });
  assert.deepEqual(next, { type: 'custom', value: '2026-10' });
});

function previewHelpers(translate: (message: string) => string): {
  staticLabel: (value: string, translate: (message: string) => string) => string;
  FieldPreviewControl: (props: { field: FieldDefinition }) => React.ReactElement;
} {
  const file = ts.createSourceFile('FieldSchemaBuilder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set(['FieldPreviewControl', 'previewLabel', 'staticLabel']);
  const declarations = file.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && Boolean(node.name && names.has(node.name.text)));
  assert.equal(declarations.length, names.size);
  const moduleSource = `${declarations.map((node) => node.getText(file)).join('\n')}\nreturn { staticLabel, FieldPreviewControl };`;
  const javascript = ts.transpileModule(moduleSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const icon = () => React.createElement('svg');
  return new Function('React', 'useFieldTranslation', 'Search', 'ChevronDown', 'FileUp', 'EyeOff', javascript)(React, () => translate, icon, icon, icon, icon);
}

type AudienceRule = {
  audience: 'role' | 'member_type' | 'user_membership';
  values: readonly string[];
  access: 'editable' | 'read_only' | 'redacted' | 'hidden';
};

type AudienceRuleHelpers = {
  audienceRulesWithType: (
    rules: readonly AudienceRule[],
    index: number,
    audience: AudienceRule['audience'],
  ) => AudienceRule[];
  audienceRulesWithout: (rules: readonly AudienceRule[], index: number) => AudienceRule[];
  audienceValues: (value: string) => string[];
};

async function audienceRuleHelpers(): Promise<AudienceRuleHelpers> {
  const file = ts.createSourceFile('FieldSchemaBuilder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set(['audienceRulesWithType', 'audienceRulesWithout', 'audienceValues']);
  const declarations = file.statements.filter((statement): statement is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(statement) && Boolean(statement.name && names.has(statement.name.text)));
  assert.equal(declarations.length, names.size);
  const moduleSource = `${declarations.map((declaration) => declaration.getText(file)).join('\n')}\nexport { audienceRulesWithType, audienceRulesWithout, audienceValues };`;
  const javascript = ts.transpileModule(moduleSource, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`;
  return await import(moduleUrl) as AudienceRuleHelpers;
}
