import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compareNumericValues, conditionOperators, fieldRenderTypes, fieldSettingPaths, fieldTypes, fieldSubmissionLimits, fieldWidths, fieldWidthAfterDrag, updateField, addFieldPreset, addPage, createFieldSchemaDocument, type FieldDefinition } from '@platform/field';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = await readFile(new URL('./field-schema-builder.tsx', import.meta.url), 'utf8');

test('condition and impact parsing preserves exact numeric values', () => {
  const javascript = ts.transpileModule(source.slice(source.indexOf('function parseImpactValue(')), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const { parseImpactValue, parseConditionValue } = new Function('compareNumericValues', `${javascript}\nreturn { parseImpactValue, parseConditionValue };`)(compareNumericValues);
  for (const exact of ['9007199254740992', '9223372036854775807', '-9223372036854775808', '1000000000000.000000000001', '9'.repeat(400)]) {
    assert.equal(parseImpactValue(exact), exact);
    assert.equal(parseConditionValue('equals', exact), exact);
    assert.deepEqual(parseConditionValue('in', `10, ${exact}, ,false`), [10, exact, false]);
  }
  for (const [text, value] of [['10', 10], ['-10.5', -10.5], ['true', true], ['false', false], ['null', null], ['010', '010'], ['', '']]) {
    assert.equal(parseImpactValue(text), value);
  }
});

test('provides the compact shared builder and modal settings contract', () => {
  assert.match(source, /from '@radix-ui\/themes'/u);
  assert.match(source, /<Theme asChild><Box minHeight="0">/u);
  assert.doesNotMatch(source, /from '\.\/(?:primitives|tabs|dialog)'|--site-(?:field|control|card)-(?:height|radius)|\bmin-h-/u);
  assert.match(source, /<Select.Root/u);
  for (const owner of ['paletteDialogFocus', 'settingsDialogFocus']) {
    assert.ok(source.includes(`onOpenAutoFocus={(event) => ${owner}.current!.open(event)}`));
    assert.ok(source.includes(`onCloseAutoFocus={(event) => ${owner}.current!.close(event, undefined, true)}`));
  }
  assert.match(source, /onValueChange=\{\(selectedValue\)/u);
  assert.match(source, /forceMount hidden=\{activePageKey !== group\.key\}/u);
  assert.match(source, /activePageKey === group\.key && <PreviewGroup/u);
  assert.match(source, /forceMount hidden=\{tab !== item\.key\}/u);
  assert.match(source, /tab === item\.key && <>/u);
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
  assert.match(source, /onPointerCancel=\{onPointerCancel\} onLostPointerCapture=\{onPointerCancel\}/);
  assert.match(source, /data-layout-grid/);
  assert.match(source, /data-field-key=\{field\.key\}/);
  assert.doesNotMatch(source, /Make \$\{field\.general\.label\} (narrower|wider)/);
  assert.match(source, /<FieldResizeHandle field=\{field\}/);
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
  assert.doesNotMatch(source, /sm:(?:min-h|h|min-w|w)-(?:8|9|10)\b/u);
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

test('move controls stay keyboard reachable and keep inherited schemas structurally locked', () => {
  const PreviewGroup = previewGroupHelpers((message) => `translated:${message}`);
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'profile', schema_key: 'member' }), revision: 'r'.repeat(43) });
  const added = addFieldPreset(page.schema, page.groupKey, 'text', 'Authored field');
  const group = { ...added.schema.groups[0]!, label: 'Authored container' };
  const props = { group, moveHintId: 'move-hint', onKeyboardMove: () => {}, structuralEditing: true };
  const html = renderToStaticMarkup(React.createElement(PreviewGroup, props));
  assert.match(html, /<button[^>]+data-field-drag-handle="field_1"/u);
  assert.match(html, /aria-label="translated:Move Authored field"/u);
  assert.match(html, /aria-label="translated:Move Authored container"/u);
  assert.match(html, /aria-describedby="move-hint"/u);
  const targets = elementTree(PreviewGroup(props)).filter((node) => node.type === 'button');
  for (const target of targets) {
    assert.equal(target.props.type, 'button');
    assert.doesNotMatch(target.props.className ?? '', /(?:^|\s)(?:min-h|h|min-w|w)-(?!0\b)\d/u, 'Themes owns control geometry; min-w-0 only allows layout shrinking.');
  }
  assert.doesNotMatch(html, /translated:Authored/u);
  const inherited = renderToStaticMarkup(React.createElement(PreviewGroup, { ...props, structuralEditing: false }));
  assert.doesNotMatch(inherited, /data-field-drag-handle|data-group-drag-handle|translated:Duplicate/u);
  assert.match(inherited, /translated:Settings for Authored field/u);
});

test('readonly Themes field previews have a separate accessible settings button without nested inputs', () => {
  const translate = (message: string) => `translated:${message}`;
  const PreviewGroup = previewGroupHelpers(translate, previewHelpers(translate).FieldPreviewControl);
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'direct-edit' }), revision: 'r'.repeat(43) });
  const added = addFieldPreset(page.schema, page.groupKey, 'month', 'Authored month', 'month');
  const group = added.schema.groups[0]!;
  const before = JSON.stringify(group);
  const edited: unknown[] = [];
  const selected: unknown[] = [];
  const props = { group, isPage: true, moveHintId: 'move-hint', onEdit: (selection: unknown) => edited.push(selection), onSelect: (selection: unknown) => selected.push(selection) };

  for (const structuralEditing of [true, false]) {
    const tree = PreviewGroup({ ...props, structuralEditing });
    const nodes = elementTree(tree);
    const preview = nodes.find((node) => node.type === 'button' && node.props['aria-label'] === 'translated:Settings for Authored month');
    assert.ok(preview);
    assert.equal(preview.props.type, 'button');
    assert.equal(preview.props.tabIndex, undefined, 'A native button keeps its standard keyboard activation.');
    assert.doesNotMatch(preview.props.className, /min-h-|rounded-|bg-|border-/u);
    const html = renderToStaticMarkup(preview);
    assert.equal((html.match(/<button\b/gu) ?? []).length, 1);
    assert.doesNotMatch(html, /<(?:input|textarea|select|a)\b/u);
    assert.match(html, /Authored month/u);
    const controls = renderToStaticMarkup(React.createElement(previewHelpers(translate).FieldPreviewControl, { field: group.fields[0]! }));
    assert.match(controls, /type="month"/u);
    assert.match(controls, /readonly=""/iu);
    assert.match(controls, /translated:Month/u);
    assert.ok(nodes.some(node => node.props.inert === true), 'Preview fields cannot intercept authoring actions or submit a response.');
    const card = nodes.find((node) => node.props['data-field-key'] === added.fieldKey);
    assert.ok(card);
    card.props.onFocusCapture();
    preview.props.onClick();
    assert.deepEqual(selected.at(-1), { kind: 'field', key: added.fieldKey });
    assert.deepEqual(edited.at(-1), { kind: 'field', key: added.fieldKey });
    if (!structuralEditing) assert.equal(nodes.filter((node) => node.props['data-field-drag-handle'] || /^translated:(?:Duplicate|Delete) /u.test(node.props['aria-label'] ?? '')).length, 0);
  }
  assert.equal(edited.length, 2, 'Each activation opens one existing settings draft.');
  assert.equal(JSON.stringify(group), before, 'Opening settings does not alter the schema.');
});

test('field actions float beside their own preview without changing idle layout or trapping pointer input', () => {
  const Resize = resizeHandleHelpers();
  const PreviewGroup = previewGroupHelpers((message) => message, undefined, Resize);
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'contextual-actions' }), revision: 'r'.repeat(43) });
  const added = addFieldPreset(page.schema, page.groupKey, 'text', 'Name');
  const group = added.schema.groups[0]!;
  const props = { group, isPage: true, structuralEditing: true, moveHintId: 'move-hint' };
  const idle = elementTree(PreviewGroup(props));
  const active = elementTree(PreviewGroup({ ...props, selection: { kind: 'field', key: added.fieldKey } }));
  const actionRow = (nodes: TestElement[]) => nodes.find((node) => node.props['data-field-actions'] === added.fieldKey);
  const idleRow = actionRow(idle);
  const activeRow = actionRow(active);
  assert.ok(idleRow);
  assert.ok(activeRow);
  assert.equal(activeRow.props.className, idleRow.props.className, 'A saved selection cannot leave desktop controls visible after hover and focus leave.');
  assert.match(idleRow.props.className, /pointer-events-none absolute end-0 top-full/u);
  assert.match(idleRow.props.className, /group-hover\/field-card:pointer-events-auto group-hover\/field-card:opacity-100/u);
  assert.match(idleRow.props.className, /group-focus-within\/field-card:pointer-events-auto group-focus-within\/field-card:opacity-100/u);
  assert.match(idleRow.props.className, /\[@media\(pointer:coarse\)\]:group-data-\[selected\]\/field-card:opacity-100/u);
  assert.doesNotMatch(idleRow.props.className, /\bhidden\b/u, 'Native keyboard targets remain reachable and reveal the parent through focus-within.');
  const card = idle.find((node) => node.props['data-field-key'] === added.fieldKey);
  assert.ok(card);
  assert.match(card.props.className, /group\/field-card relative/u);
  assert.doesNotMatch(card.props.className, /overflow-hidden/u, 'Floating controls cannot be clipped by their field.');
  assert.equal(card.props['data-selected'], undefined);
  assert.equal(active.find((node) => node.props['data-field-key'] === added.fieldKey)!.props['data-selected'], true);
  const settings = idle.find((node) => node.props['data-field-settings'] === added.fieldKey);
  assert.ok(settings);
  assert.match(settings.props.className, /pointer-events-none absolute end-0 top-0/u);
  assert.match(settings.props.className, /group-focus-within\/field-card:opacity-100/u);
  assert.ok(idle.findIndex((node) => node.props['aria-label'] === 'Settings for Name') < idle.indexOf(idleRow), 'Floating actions follow the existing edit target in keyboard order.');
  const actions = elementTree(activeRow.props.children).filter((node) => node.type === 'button');
  assert.equal(actions.length, 3);
  const resize = elementTree(activeRow.props.children).find((node) => node.type === Resize);
  assert.ok(resize, 'The resize slider belongs inside the floating action group.');
  assert.ok(elementTree(idleRow.props.children).find((node) => node.type === Resize), 'Hover can expose resizing before the field has been selected.');
  const slider = Resize(resize.props);
  assert.equal(slider.props.role, 'slider');
  assert.equal(slider.props['aria-orientation'], 'horizontal');
  assert.equal(slider.props['aria-label'], 'Resize Name');
  assert.equal((renderToStaticMarkup(activeRow).match(/<button\b/gu) ?? []).length, 4);
  const actionTree = elementTree(activeRow.props.children);
  assert.ok(actionTree.findIndex((node) => node.type === Resize) > actionTree.findIndex((node) => node.props['aria-label'] === 'Delete Name'));
  assert.doesNotMatch(slider.props.className, /absolute|translate-/u);
  for (const action of [...actions, slider]) {
    assert.doesNotMatch(action.props.className ?? '', /min-h-|min-w-|rounded-|bg-|border-/u, 'Themes owns the action control appearance.');
  }
  assert.equal(elementTree(PreviewGroup({ ...props, structuralEditing: false, selection: { kind: 'field', key: added.fieldKey } })).filter((node) => node.type === Resize).length, 0);
  assert.doesNotMatch(source, /px-2 pb-2 pt-12/u);
});

test('keyboard notices remain visible while pointer announcements keep drop geometry stationary', () => {
  const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let status: ts.JsxElement | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(file) === 'p'
      && node.openingElement.attributes.properties.some((attribute) => ts.isJsxAttribute(attribute)
        && attribute.name.getText(file) === 'role' && attribute.initializer?.getText(file) === '"status"')) status = node;
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(status);
  assert.ok(ts.isJsxElement(status.parent));
  assert.equal(status.parent.openingElement.tagName.getText(file), 'section', 'No zero-height or positioned ancestor may overlay the fields.');
  const javascript = ts.transpileModule(`return (${status.getText(file)});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const render = new Function('React', 'moveNotice', 'keyboardMove', 'moveTarget', 'draggedFieldKey', 'draggedGroupKey', javascript) as
    (react: typeof React, notice: string, keyboard?: unknown, target?: unknown, field?: string, group?: string) => TestElement;
  for (const active of [[{}, undefined, undefined, undefined]] as const) {
    const notice = render(React, 'Name: Page 1, position 2 of 3.', ...active);
    assert.equal(notice.props.role, 'status');
    assert.equal(notice.props['aria-live'], 'polite');
    assert.equal(notice.props['aria-atomic'], 'true');
    assert.doesNotMatch(notice.props.className, /sr-only|sticky|absolute|fixed|\bh-0\b/u);
    assert.equal(notice.props.className, '', 'Keyboard announcements use the surrounding default typography.');
    assert.match(renderToStaticMarkup(notice), /Name: Page 1, position 2 of 3\./u);
  }
  for (const active of [[undefined, {}, undefined, undefined], [undefined, undefined, 'field', undefined],
    [undefined, undefined, undefined, 'group']] as const) {
    const notice = render(React, 'Name: Page 1, position 2 of 3.', ...active);
    assert.equal(notice.props.className, 'sr-only', 'A pointer/native drag cannot insert a row and move its own hit targets.');
    assert.equal(notice.props['aria-live'], 'polite');
    assert.equal(notice.props.children, 'Name: Page 1, position 2 of 3.', 'Pointer targets remain announced for assistive technology.');
  }
  for (const text of ['', 'Moved Name.', 'Move cancelled.', 'Content changed. Start the move again.']) {
    const notice = render(React, text);
    assert.equal(notice.props.className, 'sr-only', 'Inactive notices reserve no permanent row.');
    assert.equal(notice.props.children, text, 'Completed/cancelled moves remain announced.');
  }
  assert.equal(render(React, '', {}).props.className, 'sr-only');
});

test('inline resizing uses the owning grid and preserves pointer completion, cancellation and bounded keyboard changes', () => {
  const Resize = resizeHandleHelpers();
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'inline-resize' }), revision: 'r'.repeat(43) });
  const added = addFieldPreset(page.schema, page.groupKey, 'text', 'Name');
  let schema = updateField(added.schema, added.fieldKey, (field) => ({ ...field, general: { ...field.general, width: 6 } }));
  const width = () => schema.groups[0]!.fields[0]!.general.width;
  const render = () => Resize({ field: schema.groups[0]!.fields[0]!, onChange: (next: FieldDefinition['general']['width']) => { schema = updateField(schema, added.fieldKey, (field) => ({ ...field, general: { ...field.general, width: next } })); } });
  const captured = new Set<number>();
  let focused = 0;
  let captureFails = false;
  const geometry: string[] = [];
  const grid = { getBoundingClientRect: () => ({ width: 1200 }) };
  const card = { closest: (selector: string) => { geometry.push(selector); return grid; }, getBoundingClientRect: () => ({ width: 600 }) };
  const control = {
    focus: () => { focused++; },
    closest: (selector: string) => { geometry.push(selector); return card; },
    setPointerCapture: (id: number) => { if (captureFails) throw new Error('Detached pointer'); captured.add(id); },
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => { captured.delete(id); },
  };
  const pointer = (clientX: number, pointerId = 1) => ({ currentTarget: control, clientX, pointerId, button: 0, isPrimary: true, preventDefault() {}, stopPropagation() {} });
  const key = (value: string) => render().props.onKeyDown({ key: value, currentTarget: control, preventDefault() {} });

  const resize = render();
  assert.equal(resize.props.role, 'slider');
  assert.equal(resize.props['aria-orientation'], 'horizontal');
  assert.equal(resize.props.children.type, 'svg');
  assert.equal(resize.props.children.props.className, 'h-4 w-4');
  assert.equal(resize.props.children.props['aria-hidden'], 'true');

  render().props.onPointerDown(pointer(100));
  assert.equal(focused, 1, 'Pointer resizing keeps focus-within active while the pointer leaves the floating toolbar.');
  render().props.onPointerMove(pointer(400, 2));
  assert.equal(width(), 6, 'A different pointer cannot resize the field.');
  render().props.onPointerMove(pointer(300));
  assert.equal(width(), 8, 'The delta uses the 1200px owning grid, rather than the 600px field or toolbar.');
  render().props.onPointerUp(pointer(300));
  render().props.onLostPointerCapture(pointer(300));
  assert.equal(width(), 8, 'Releasing capture after completion cannot roll back the accepted width.');
  assert.equal(captured.size, 0);
  assert.deepEqual(geometry.slice(0, 2), ['[data-field-key]', '[data-layout-grid]']);

  render().props.onPointerDown(pointer(100));
  render().props.onPointerMove(pointer(1000));
  assert.equal(width(), 12);
  render().props.onPointerCancel(pointer(1000));
  assert.equal(width(), 8);
  assert.equal(captured.size, 0);
  render().props.onPointerDown(pointer(100));
  render().props.onPointerMove(pointer(-1000));
  assert.equal(width(), 3);
  key('Escape');
  assert.equal(width(), 8);
  assert.equal(captured.size, 0);

  key('Home'); assert.equal(width(), 3);
  key('ArrowLeft'); assert.equal(width(), 3);
  key('End'); assert.equal(width(), 12);
  key('ArrowRight'); assert.equal(width(), 12);
  key('ArrowDown'); assert.equal(width(), 9);
  key('ArrowUp'); assert.equal(width(), 12);
  assert.equal(schema.groups[0]!.fields[0]!.key, added.fieldKey);

  captureFails = true;
  render().props.onPointerDown(pointer(100));
  render().props.onPointerMove(pointer(-1000));
  assert.equal(width(), 12, 'Failed capture cannot leave an active resize session.');
  captureFails = false;
  render().props.onPointerDown(pointer(100));
  render().props.onPointerMove(pointer(-200));
  assert.equal(width(), 9, 'A failed capture does not block the next explicit resize.');
  render().props.onLostPointerCapture(pointer(-200));
  assert.equal(width(), 12);
});

test('a completed or canceled drag suppresses exactly its synthetic click before direct editing', () => {
  const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let capture: ts.ArrowFunction | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'onClickCapture' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isArrowFunction(node.initializer.expression)) capture = node.initializer.expression;
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(capture);
  const javascript = ts.transpileModule(`const capture = ${capture.getText(file)};\nreturn capture;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const pending = { current: true };
  const captureClick = new Function('suppressDragClick', javascript)(pending);
  let prevented = 0;
  let stopped = 0;
  const event = { preventDefault: () => prevented++, stopPropagation: () => stopped++ };
  captureClick(event);
  assert.equal(pending.current, false);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
  captureClick(event);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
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
  assert.match(monthHtml, /translated:Month/u);
  assert.match(monthHtml, /<input[^>]*type="month"[^>]*readonly=""/iu);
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
  const Input = ({ children, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => React.createElement('div', null, children, React.createElement('input', props));
  return new Function('React', 'useFieldTranslation', 'Search', 'FileUp', 'EyeOff', 'Input', 'Textarea', 'Select', 'RadioGroup', 'Switch', 'Checkbox', 'Text', 'Flex', 'TextField', 'Button', javascript)(React, () => translate, icon, icon, icon, Input, 'textarea', { Root: 'div', Trigger: 'button', Content: 'div', Item: 'div' }, { Root: 'div', Item: 'div' }, 'button', 'button', 'label', 'div', { Slot: 'span' }, 'button');
}

type TestElement = React.ReactElement<Record<string, any>>;

function elementTree(node: React.ReactNode): TestElement[] {
  return React.Children.toArray(node).flatMap((child) => React.isValidElement<Record<string, any>>(child) ? [child, ...elementTree(child.props.children)] : []);
}

function previewGroupHelpers(translate: (message: string) => string, FieldPreviewControl: React.ComponentType<any> = () => null, FieldResizeHandle: React.ComponentType<any> = () => null) {
  const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'PreviewGroup');
  assert.ok(declaration);
  const javascript = ts.transpileModule(`${declaration.getText(file)}\nreturn PreviewGroup;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const icon = () => React.createElement('svg');
  return new Function('React', 'useFieldTranslation', 'GripVertical', 'Grid2X2', 'Settings2', 'Copy', 'Trash2', 'Plus', 'FieldPreviewControl', 'FieldResizeHandle', 'Button', 'ThemeIconButton', 'Card', 'Flex', javascript)(React, () => translate, icon, icon, icon, icon, icon, icon, FieldPreviewControl, FieldResizeHandle, 'button', 'button', 'div', 'div');
}

function resizeHandleHelpers() {
  const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'FieldResizeHandle');
  assert.ok(declaration);
  const javascript = ts.transpileModule(`${declaration.getText(file)}\nreturn FieldResizeHandle;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const drag = { current: null };
  return new Function('React', 'useFieldTranslation', 'useRef', 'fieldWidths', 'fieldWidthAfterDrag', 'MoveHorizontal', 'ThemeIconButton', javascript)(React, () => (message: string) => message, () => drag, fieldWidths, fieldWidthAfterDrag, 'svg', 'button');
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
