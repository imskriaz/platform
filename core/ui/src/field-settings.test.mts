import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { addFieldPreset, addPage, createFieldDefinition, createFieldSchemaDocument, fieldSchemaLimits, findField, findGroup, flattenFields, updateField, updateGroup, validateFieldSchemaDefinition, type FieldDefinition } from '@platform/field';

const source = await readFile(new URL('./field-schema-builder.tsx', import.meta.url), 'utf8');
const file = ts.createSourceFile('builder.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
type Element = React.ReactElement<Record<string, any>>;

function tree(node: React.ReactNode): Element[] {
  return React.Children.toArray(node).flatMap((child) => React.isValidElement<Record<string, any>>(child)
    ? [child, ...tree(child.props.children)] : []);
}

function component(name: string, dependencies: Record<string, unknown> = {}) {
  const declaration = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, name);
  const javascript = ts.transpileModule(`${declaration.getText(file)}\nreturn ${name};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const scope = {
    React, useId: () => 'settings-id', useState: (initial: unknown) => [initial, () => {}], useFieldTranslation: () => (message: string) => message,
    Check: 'check-control', Control: 'label', Input: 'input', Textarea: 'textarea',
    Select: { Root: 'select-root', Trigger: 'select-trigger', Content: 'select-content', Item: 'option' },
    Text: 'label', Flex: 'div', Box: 'div', Checkbox: 'button', ThemeIconButton: 'button',
    Button: 'button', ArrowUp: 'svg', ArrowDown: 'svg', Trash2: 'svg', SettingsSection: 'settings-section', ValueSourceEditor: 'value-source',
    DefaultValueEditor: 'default-value', QuerySourceEditor: 'query-source',
    AccordionItem: 'accordion-item', AccordionTrigger: 'accordion-trigger', AccordionContent: 'accordion-content',
    EntriesEditor: 'entries-editor', ConditionEditor: 'condition-editor', fieldSchemaLimits, staticLabel: (value: string) => value,
    ...dependencies,
  };
  return new Function(...Object.keys(scope), javascript)(...Object.values(scope));
}

function field(): FieldDefinition {
  const page = addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'settings-test' }), revision: 'A'.repeat(43) });
  return addFieldPreset(page.schema, page.groupKey, 'text', 'Name').schema.groups[0]!.fields[0]!;
}

function find(node: React.ReactNode, predicate: (element: Element) => boolean): Element {
  const element = tree(node).find(predicate);
  assert.ok(element, 'Expected settings control');
  return element;
}

function select(node: React.ReactNode, id: string): Element {
  return find(node, item => item.type === 'select-root' && tree(item.props.children).some(child => child.props.id === id));
}

test('disabling a section hides dependent controls and retains its enable control and hint', () => {
  const Section = component('SettingsSection');
  const props = { label: 'Enable conditions', enabled: false, hint: 'Saved rules are kept.', onEnabledChange() {}, children: React.createElement('input', { 'aria-label': 'Matching value' }) };
  const hidden = renderToStaticMarkup(React.createElement(Section, props));
  assert.match(hidden, /Enable conditions/u);
  assert.match(hidden, /Saved rules are kept\./u);
  assert.doesNotMatch(hidden, /Matching value/u);
  const shown = renderToStaticMarkup(React.createElement(Section, { ...props, enabled: true }));
  assert.match(shown, /Matching value/u);
  const titled = renderToStaticMarkup(React.createElement(Section, { label: 'Query source', children: 'Provider' }));
  assert.match(titled, /<h3[^>]*>Query source<\/h3>/u);
});

test('compact settings retain explicit labels, hints and their owning native controls', () => {
  const Control = component('Control');
  const html = renderToStaticMarkup(React.createElement(Control, { label: 'Long translated setting label', htmlFor: 'compact-setting', hint: 'Saved with the field.' },
    React.createElement('input', { id: 'compact-setting', defaultValue: 'Saved value' })));
  assert.match(html, /<label[^>]*for="compact-setting"[^>]*>Long translated setting label<\/label>/u);
  assert.match(html, /<input[^>]*id="compact-setting"/u);
  assert.match(html, /Saved with the field\./u);
});

test('retained source settings remain reachable and clearing an optional provider does not poison an entries source', () => {
  const Query = component('QuerySourceEditor');
  const Editor = component('ValueSourceEditor');
  let current: any = { type: 'query', provider_key: 'members', query: { resource: 'members', label_field: 'label', value_field: 'value' }, entries: [{ value: 'a', label: 'A' }] };
  const onChange = (next: unknown) => { current = next; };
  const query = Query({ value: current, prefix: 'source', onChange });
  find(query, node => node.props.id === 'source-provider').props.onChange({ target: { value: '' } });
  assert.equal(current.provider_key, undefined);
  select(Editor({ value: current, prefix: 'source', onChange }), 'source-type').props.onValueChange('entries');
  assert.ok(find(Editor({ value: current, onChange }), node => node.props.children === 'Saved source settings'));
  assert.ok(find(Editor({ value: current, onChange }), node => node.type === 'query-source'));
  const document = createFieldSchemaDocument({ context_key: 'form', schema_key: 'retained-source' });
  const page = addPage({ ...document, revision: 'A'.repeat(43) });
  const original = createFieldDefinition({ key: 'choices', field_type: 'select', label: 'Choices' });
  assert.doesNotThrow(() => validateFieldSchemaDefinition({ ...page.schema, groups: page.schema.groups.map(group => ({ ...group, fields: [{ ...original, options: current }] })) }));
  current = { ...current, type: 'query', provider_key: 'members' };
  assert.ok(find(Editor({ value: current, onChange }), node => node.type === 'entries-editor'));
});

test('default and option enable switches preserve independent source configuration', () => {
  const Populate = component('PopulateSettings');
  let current = { ...field(), field_type: 'select' as const, default: { type: 'custom' as const, value: 'engineering' }, options: { type: 'entries' as const, entries: [{ value: 'engineering', label: 'Engineering' }] } } as FieldDefinition;
  const original = structuredClone(current);
  const render = () => Populate({ field: current, fields: [current], onChange: (next: FieldDefinition) => { current = next; } });
  for (const label of ['Default value', 'Options']) {
    find(render(), (node) => node.props.label === label).props.onEnabledChange(false);
    const disabled = find(render(), (node) => node.props.label === label);
    assert.equal(disabled.props.enabled, false);
    disabled.props.onEnabledChange(true);
  }
  assert.deepEqual(current.default, { ...original.default, enabled: true });
  assert.deepEqual(current.options, { ...original.options, enabled: true });
  assert.equal(original.default?.enabled, undefined);
});

test('saved source disclosure toggles its named region without changing retained configuration', () => {
  let open = false;
  const Editor = component('ValueSourceEditor', { useState: () => [open, (next: (current: boolean) => boolean) => { open = next(open); }] });
  const value = { type: 'entries', entries: [{ value: 'a', label: 'A' }], provider_key: 'members', query: { resource: 'members', label_field: 'label', value_field: 'value' } };
  const render = () => Editor({ value, onChange() { assert.fail('Showing saved settings cannot change a source.'); } });
  const trigger = () => find(render(), node => node.props.children === 'Saved source settings');
  assert.equal(trigger().props['aria-expanded'], false);
  assert.equal(find(render(), node => node.props.id === trigger().props['aria-controls']).props.hidden, true);
  trigger().props.onClick();
  assert.equal(trigger().props['aria-expanded'], true);
  assert.equal(find(render(), node => node.props.id === trigger().props['aria-controls']).props.hidden, false);
  trigger().props.onClick();
  assert.equal(trigger().props['aria-expanded'], false);
});

test('source type selection retains entries and provider settings and initializes a valid delegate target', () => {
  const Editor = component('ValueSourceEditor');
  const self = field();
  const other = { ...field(), key: 'department' };
  const original = { type: 'entries', enabled: false, entries: [{ value: 'a', label: 'A' }], provider_key: 'members' };
  let next: any;
  const props = { value: original, fields: [self, other], excludeFieldKey: self.key, prefix: 'option-source', onChange(value: unknown) { next = value; } };
  select(Editor(props), 'option-source-type').props.onValueChange('delegate');
  assert.deepEqual(next, { ...original, type: 'delegate', delegate_field_key: 'department' });
  select(Editor({ ...props, value: next }), 'option-source-type').props.onValueChange('entries');
  assert.deepEqual(next.entries, original.entries);
  assert.equal(next.enabled, false);
  assert.equal(original.type, 'entries');
});

test('delegate picker excludes itself and displays a missing saved reference until repaired', () => {
  const Editor = component('ValueSourceEditor');
  const self = field();
  const other = { ...field(), key: 'department', general: { ...self.general, label: 'Department' } };
  let next: any;
  const props = { value: { type: 'delegate', delegate_field_key: 'removed_field' }, fields: [self, other], excludeFieldKey: self.key, onChange(value: unknown) { next = value; } };
  const picker = select(Editor(props), 'value-source-delegate-field');
  const options = tree(picker.props.children).filter(node => node.type === 'option');
  assert.deepEqual(options.map((node) => node.props.value), ['removed_field', 'department']);
  assert.equal(options[0]!.props.disabled, true);
  picker.props.onValueChange('department');
  assert.equal(next.delegate_field_key, 'department');
  const empty = Editor({ ...props, fields: [self] });
  assert.equal(find(empty, (node) => node.type === 'option' && node.props.value === 'delegate').props.disabled, true);
});

test('suggestion and individual mapping switches retain saved maps while removal deletes only the chosen map', () => {
  const Suggestions = component('SuggestionSettings');
  const self = field();
  const other = { ...field(), key: 'department' };
  let current: FieldDefinition = { ...self, suggestions: { enabled: true, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'department' }, { source_field: 'email', target_field_key: 'department' }] } };
  const original = structuredClone(current.suggestions);
  const render = () => Suggestions({ field: current, fields: [current, other], onChange: (next: FieldDefinition) => { current = next; } });
  const target = select(render(), 'mapping-target-0');
  assert.deepEqual(tree(target.props.children).filter(node => node.type === 'option').map((node) => node.props.value), ['department']);
  const stale = Suggestions({ field: { ...current, suggestions: { ...current.suggestions!, mappings: [{ source_field: 'name', target_field_key: 'removed_field' }] } }, fields: [current, other], onChange() {} });
  const unavailable = tree(select(stale, 'mapping-target-0').props.children).find(node => node.type === 'option')!;
  assert.equal(unavailable.props.value, 'removed_field');
  assert.equal(unavailable.props.disabled, true);
  find(render(), (node) => node.props.label === 'Mapping 1').props.onEnabledChange(false);
  assert.deepEqual(current.suggestions!.mappings[0], { ...original!.mappings[0], enabled: false });
  find(render(), (node) => node.props.label === 'Enable suggestions').props.onEnabledChange(false);
  assert.equal(current.suggestions!.enabled, false);
  find(render(), (node) => node.props.label === 'Enable suggestions').props.onEnabledChange(true);
  assert.equal(current.suggestions!.mappings[0]!.enabled, false);
  find(render(), (node) => node.props.label === 'Mapping 1').props.onEnabledChange(true);
  const firstMap = find(render(), (node) => node.props.label === 'Mapping 1');
  find(firstMap, (node) => node.props.children === 'Remove mapping').props.onClick();
  assert.deepEqual(current.suggestions!.mappings, [original!.mappings[1]]);
  assert.equal(original!.mappings.length, 2);
});

test('condition switches preserve rules and adding after deletion uses a unique key', () => {
  const Conditions = component('ConditionSettings');
  const self = field();
  const other = { ...field(), key: 'department' };
  const condition = { key: 'condition_2', match: 'all' as const, rules: [{ field_key: 'department', operator: 'equals' as const, value: 'engineering' }], impacts: [{ setting: 'input.required' as const, value: true }] };
  const conditions = [{ ...condition, enabled: false }, { ...condition, key: 'condition_4' }];
  let current: FieldDefinition = { ...self, conditions };
  const render = () => Conditions({ field: current, fields: [current, other], onChange: (next: FieldDefinition) => { current = next; } });
  find(render(), (node) => node.props.label === 'Enable conditions').props.onEnabledChange(false);
  assert.equal(current.conditions_enabled, false);
  assert.deepEqual(current.conditions, conditions);
  find(render(), (node) => node.props.label === 'Enable conditions').props.onEnabledChange(true);
  assert.equal(current.conditions_enabled, true);
  assert.deepEqual(current.conditions, conditions);
  find(render(), (node) => node.props.children === 'Add condition').props.onClick();
  assert.equal(new Set(current.conditions.map((entry) => entry.key)).size, 3);
  assert.deepEqual(current.conditions[0], conditions[0]);
  const noCandidates = Conditions({ field: { ...self, conditions: [] }, fields: [self], onChange() { assert.fail('A condition requires another field'); } });
  assert.equal(noCandidates.props.disabled, true);
  noCandidates.props.onEnabledChange(true);
});

test('entry editing preserves arbitrary labels, moves rows, removes choices and creates unique values within bounds', () => {
  const Editor = component('EntriesEditor');
  const original = [{ value: 'option_2', label: 'Engineering | Research' }, { value: 'custom', label: 'Support' }];
  let entries = structuredClone(original);
  const render = () => Editor({ entries, prefix: 'option-source', onChange(next: typeof entries) { entries = next; } });
  const up = tree(render()).filter((node) => node.props['aria-label'] === 'Move up');
  const down = tree(render()).filter((node) => node.props['aria-label'] === 'Move down');
  assert.equal(up[0]!.props.disabled, true);
  assert.equal(down[1]!.props.disabled, true);
  down[0]!.props.onClick();
  assert.deepEqual(entries, [original[1], original[0]]);
  find(render(), (node) => node.props.id === 'option-source-label-1').props.onChange({ target: { value: 'Engineering | Research\nTeam' } });
  assert.equal(entries[1]!.label, 'Engineering | Research\nTeam');
  find(render(), (node) => node.props.children === 'Add another option').props.onClick();
  assert.equal(entries[2]!.value, 'option_1');
  find(render(), (node) => node.props['aria-label'] === 'Remove option').props.onClick();
  assert.deepEqual(entries.map((entry) => entry.value), ['option_2', 'option_1']);
  find(render(), (node) => node.props.children === 'Add another option').props.onClick();
  assert.equal(entries[2]!.value, 'option_3');
  const full = Editor({ entries: Array.from({ length: fieldSchemaLimits.entries }, (_, index) => ({ value: String(index), label: String(index) })), prefix: 'full', onChange() {} });
  assert.equal(find(full, (node) => node.props.children === 'Add another option').props.disabled, true);
  assert.equal(original[0]!.label, 'Engineering | Research');
});

test('Apply rejects missing references and accepts inherited reference fields without copying them into the saved definition', () => {
  let apply: ts.VariableDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'applySettings') apply = node;
    ts.forEachChild(node, visit);
  };
  visit(file);
  const callback = apply as ts.VariableDeclaration | undefined;
  assert.ok(callback?.initializer);
  const javascript = ts.transpileModule(`return (${callback.initializer.getText(file)});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const current = field();
  const unrelated = { ...field(), key: 'unrelated', general: { ...current.general, label: 'Latest unrelated edit' } };
  const definition = { ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'settings-apply' }), revision: 'A'.repeat(43), groups: [{ ...addPage({ ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'group' }), revision: 'A'.repeat(43) }).schema.groups[0]!, fields: [current, unrelated] }] };
  const draft = { ...current, default: { type: 'delegate', delegate_field_key: 'inherited', enabled: false } };
  for (const scenario of ['missing-reference', 'inherited-reference', 'removed-field']) {
    const supplied = scenario === 'inherited-reference';
    let error: unknown;
    let committed: any;
    let closed = false;
    const scope = {
      settingsDraft: { kind: 'field', value: draft }, latestDefinition: { current: scenario === 'removed-field' ? { ...definition, groups: definition.groups.map((group) => ({ ...group, fields: [unrelated] })) } : definition },
      updateField, updateGroup, findField, findGroup, flattenFields, validateFieldSchemaDefinition, mode: 'definition',
      fieldTargetGroupKey: undefined, groupTargetParentKey: undefined,
      referenceFields: supplied ? [{ ...field(), key: 'inherited' }] : [],
      setSettingsError(value: boolean) { error = value; },
      commitDefinition(value: unknown) { committed = value; },
      setSettingsDraft(value: unknown) { closed = value === undefined; },
      setCreatedBaseline() {}, setFieldTargetGroupKey() {},
    };
    new Function(...Object.keys(scope), javascript)(...Object.values(scope))();
    assert.equal(error, !supplied);
    assert.equal(closed, supplied);
    if (supplied) {
      assert.equal(committed.groups[0].fields.length, 2);
      assert.equal(committed.groups[0].fields[0].default.delegate_field_key, 'inherited');
      assert.equal(committed.groups[0].fields[1].general.label, 'Latest unrelated edit');
    } else assert.equal(committed, undefined);
  }
});
