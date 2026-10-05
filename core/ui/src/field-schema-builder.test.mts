import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fieldTypes } from '@platform/field';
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
  assert.match(source, /aria-label="Field library"/);
  assert.match(source, />Add fields</);
  assert.match(source, /placeholder="Search fields"/);
  for (const category of ['Basic information', 'Text', 'Numbers', 'Choices', 'Date and time', 'Uploads', 'Advanced']) {
    assert.match(source, new RegExp(`label: '${category}'`));
  }
  for (const fieldType of fieldTypes) {
    assert.match(source, new RegExp(`type: '${fieldType}'`));
  }
  assert.match(source, />Layout</);
  assert.match(source, /aria-label=\{`\$\{schemaLabel\} pages`\}/);
  assert.match(source, /<TabsContent key=\{group\.key\} value=\{group\.key\} className=/);
  assert.match(source, /aria-label="Page tabs"/);
  assert.doesNotMatch(source, />Pages<\/span>/);
  assert.doesNotMatch(source, />\{schemaLabel\} builder<\/h2>/);
  assert.doesNotMatch(source, /Choose an element, then select it on the canvas to edit/);
  assert.doesNotMatch(source, /max-w-7xl/);
  assert.match(source, /showPageNavigation = true/);
  assert.match(source, /onActivePageChange\?\.\(pageKey\)/);
  for (const field of ['Currency', 'Percentage', 'Calculated', 'Rating', 'Opinion scale', 'Consent', 'Time', 'Month', 'Image upload', 'Signature']) {
    assert.match(source, new RegExp(`label: '${field}'`));
  }
  assert.match(source, /aria-label="Add page"/);
  assert.match(source, />Add empty page</);
  assert.match(source, />Add field or container</);
  assert.match(source, /presentation="dialog"/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /label="Container"/);
  assert.doesNotMatch(source, /label="Page"/);
  assert.doesNotMatch(source, /field-library-grid/);
  assert.doesNotMatch(source, /onApplyColumns/);
  assert.match(source, /label="Field columns"/);
  assert.match(source, /label="Grid width"/);
  assert.match(source, />Custom widths</);
  assert.match(source, /<Dialog open=\{Boolean\(settingsDraft\)\}/);
  assert.match(source, /latestDefinition\.current = definition/);
  assert.match(source, /addPage\(latestDefinition\.current\)/);
  assert.match(source, />Cancel</);
  assert.match(source, />Apply</);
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
  assert.match(source, /Duplicate \$\{field\.general\.label\}/);
  assert.match(source, /Settings for \$\{field\.general\.label\}/);
  assert.match(source, /Delete \$\{field\.general\.label\}/);
  assert.match(source, /onDuplicateField=\{duplicateFieldElement\}/);
  assert.match(source, /onRemoveField=\{removeFieldElement\}/);
  assert.match(source, /Repeat this field/);
  assert.match(source, /Repeat this container/);
  assert.match(source, /Pages define navigation steps and cannot repeat/);
  assert.doesNotMatch(source, /xl:grid-cols-\[230px/);
  assert.match(source, /function FieldPreviewControl/);
  assert.match(source, /aria-label="Page settings"/);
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
  assert.match(source, /aria-label=\{`Audience for rule \$\{ruleNumber\}`\}/);
  assert.match(source, /aria-label=\{`Access for rule \$\{ruleNumber\}`\}/);
  assert.match(source, /aria-label=\{`Values for rule \$\{ruleNumber\}`\}/);
  assert.match(source, /aria-label=\{`Remove audience rule \$\{ruleNumber\}`\}/);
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
