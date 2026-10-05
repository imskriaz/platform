import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@platform/field';
import {
  addChildGroup,
  addContainer,
  addField,
  addFieldPreset,
  addGroup,
  addPage,
  applyColumnLayout,
  createField,
  createGroup,
  duplicateField,
  findField,
  findGroup,
  fieldWithType,
  insertionGroupKey,
  moveFieldToGroup,
  moveGroupToParent,
  groupParentKey,
  removeSelection,
  resizeField,
  fieldWidthAfterDrag,
  moveSelection,
  storageKindForFieldType,
} from './builder-model.ts';

const empty: FieldSchemaDefinition = { context_key: 'profile', schema_key: 'profile', revision: 'revision', groups: [] };

test('pointer resize snaps actual canvas columns and bounds malformed or extreme movement', () => {
  assert.equal(fieldWidthAfterDrag(12, -100, 1200), 12);
  assert.equal(fieldWidthAfterDrag(12, -300, 1200), 9);
  assert.equal(fieldWidthAfterDrag(12, -600, 1200), 6);
  assert.equal(fieldWidthAfterDrag(3, 300, 1200), 6);
  assert.equal(fieldWidthAfterDrag(6, -10000, 1200), 3);
  assert.equal(fieldWidthAfterDrag(6, 10000, 1200), 12);
  assert.equal(fieldWidthAfterDrag(6, Number.NaN, 1200), 6);
  assert.equal(fieldWidthAfterDrag(6, 100, 0), 6);
});

test('sequential canvas edits preserve the prior field when adding a page', () => {
  const page = addPage(empty);
  const withField = addField(page.schema, page.groupKey, 'text', 'Name').schema;
  const withSecondPage = addPage(withField).schema;
  assert.equal(findGroup(withSecondPage, page.groupKey)?.fields.length, 1);
  assert.equal(withSecondPage.groups.length, 2);
});

test('duplicates saved identities independently and rebinds self conditions', () => {
  const schema = addField(addGroup(empty), 'section_1').schema;
  const source = schema.groups[0]!.fields[0]!;
  source.id = '123';
  source.conditions = [{ key: 'condition_1', match: 'all', rules: [{ field_key: 'field_1', operator: 'equals', value: 'yes' }], impacts: [{ setting: 'input.required', value: true }] }];
  const result = duplicateField(schema, 'field_1');
  const duplicate = findField(result.schema, result.fieldKey)!;
  assert.equal(duplicate.id, undefined);
  assert.equal(duplicate.conditions[0]?.rules[0]?.field_key, result.fieldKey);
  assert.equal(findField(schema, 'field_1')?.id, '123');
});

test('insertion stays within the visible page for stale selections', () => {
  const schema = addPage(addPage(empty).schema).schema;
  assert.equal(insertionGroupKey(schema, { kind: 'group', key: 'page_1' }, 'page_2'), 'page_2');
});

test('removing a field clears dependent rules and sources without mutating the original', () => {
  const schema = addField(addField(addGroup(empty), 'section_1').schema, 'section_1').schema;
  const dependent = findField(schema, 'field_2')!;
  dependent.default = { type: 'delegate', delegate_field_key: 'field_1' };
  dependent.conditions = [{ key: 'condition_1', match: 'all', rules: [{ field_key: 'field_1', operator: 'equals', value: 'yes' }], impacts: [{ setting: 'input.required', value: true }] }];
  const next = removeSelection(schema, { kind: 'field', key: 'field_1' });
  assert.equal(findField(next, 'field_2')?.default, undefined);
  assert.deepEqual(findField(next, 'field_2')?.conditions, []);
  assert.equal(dependent.conditions.length, 1);
});

test('adds ordered groups and fields with stable unique keys', () => {
  const withGroups = addGroup(addGroup(empty));
  assert.deepEqual(withGroups.groups.map(({ key, sort_order }) => ({ key, sort_order })), [
    { key: 'section_1', sort_order: 0 },
    { key: 'section_2', sort_order: 1 },
  ]);
  const first = addField(withGroups, 'section_1');
  const second = addField(first.schema, 'section_1');
  assert.deepEqual(second.schema.groups[0]?.fields.map((field) => field.key), ['field_1', 'field_2']);
  assert.deepEqual(moveSelection(second.schema, { kind: 'field', key: 'field_2' }, -1).groups[0]?.fields.map((field) => field.key), ['field_2', 'field_1']);
  const nested = addChildGroup(second.schema, 'section_1');
  assert.equal(nested.schema.groups[0]?.groups[0]?.key, 'group_1');
});

test('derives one storage kind for each input type', () => {
  assert.equal(storageKindForFieldType('toggle'), 'boolean');
  assert.equal(storageKindForFieldType('checkbox'), 'json');
  assert.equal(storageKindForFieldType('date'), 'text');
  assert.equal(storageKindForFieldType('month'), 'text');
  assert.equal(storageKindForFieldType('text'), 'text');
  assert.equal(createGroup('identity').fields.length, 0);
});

test('changes field types without retaining incompatible presentation state', () => {
  const select = fieldWithType(createField('choice'), 'select');
  assert.deepEqual(select.options, { type: 'entries', entries: [] });

  const password = fieldWithType(select, 'password');
  assert.equal(password.input.password, true);
  assert.equal(password.general.render_type, 'password_input');
  assert.equal(password.options, undefined);
});

test('creates reusable vendor-neutral field presets from the core field contract', () => {
  const page = addPage(empty);
  const currency = addFieldPreset(page.schema, page.groupKey, 'number', 'Currency', 'currency');
  const rating = addFieldPreset(currency.schema, page.groupKey, 'radio', 'Rating', 'rating');
  const consent = addFieldPreset(rating.schema, page.groupKey, 'toggle', 'Consent', 'consent');

  assert.equal(findField(consent.schema, currency.fieldKey)?.input.mask, 'currency');
  assert.equal(findField(consent.schema, currency.fieldKey)?.value_kind, 'decimal');
  assert.deepEqual(findField(consent.schema, rating.fieldKey)?.options?.entries?.map((entry) => entry.value), ['1', '2', '3', '4', '5']);
  assert.equal(findField(consent.schema, consent.fieldKey)?.input.required, true);
});

test('presets create canonical month and searchable checkbox definitions', () => {
  const page = addPage(empty);
  const month = addFieldPreset(page.schema, page.groupKey, 'text', 'Month', 'month');
  const choices = addFieldPreset(month.schema, page.groupKey, 'text', 'Topics', 'searchable_multiselect');
  const monthField = findField(choices.schema, month.fieldKey)!;
  const choicesField = findField(choices.schema, choices.fieldKey)!;
  assert.equal(monthField.field_type, 'month');
  assert.equal(monthField.value_kind, 'text');
  assert.equal(monthField.general.render_type, 'month_picker');
  assert.equal(monthField.input.mask, '');
  assert.equal(choicesField.field_type, 'checkbox');
  assert.equal(choicesField.value_kind, 'json');
  assert.equal(choicesField.general.render_type, 'searchable_multiselect');
  assert.deepEqual(choicesField.options, { type: 'entries', entries: [] });
  assert.equal(fieldWithType(choicesField, 'month').options, undefined);
  assert.equal(fieldWithType(choicesField, 'month').general.render_type, 'month_picker');
});

test('adds Gutenberg-style Page, Container, and typed field elements', () => {
  const page = addPage(empty);
  assert.equal(page.schema.groups[0]?.label, 'Page 1');
  assert.equal(page.schema.groups[0]?.step?.label, 'Page 1');

  const container = addContainer(page.schema, page.groupKey);
  assert.equal(container.schema.groups[0]?.groups[0]?.label, 'Container');
  const field = addField(container.schema, container.groupKey, 'email');
  assert.equal(field.schema.groups[0]?.groups[0]?.fields[0]?.field_type, 'email');
  assert.equal(field.schema.groups[0]?.groups[0]?.fields[0]?.general.render_type, 'email_input');
  assert.equal(field.schema.groups[0]?.groups[0]?.fields[0]?.general.label, 'Email');
  assert.equal(createField('password', 'Password', 'password').input.password, true);
});

test('promotes existing root sections to ordered pages when a page is added', () => {
  const section = addGroup(empty);
  const page = addPage(section);
  const nextPage = addPage(page.schema);
  const moved = moveSelection(nextPage.schema, { kind: 'group', key: nextPage.groupKey }, -1);

  assert.deepEqual(page.schema.groups.map((group) => group.step?.sort_order), [0, 1]);
  assert.equal(page.schema.groups[0]?.step?.label, 'Untitled section');
  assert.equal(page.schema.groups[1]?.label, 'Page 2');
  assert.equal(moved.groups[1]?.key, nextPage.groupKey);
  assert.deepEqual(moved.groups.map((group) => group.step?.sort_order), [0, 1, 2]);
});

test('inserts beside the current field or into the first available layout container', () => {
  const page = addPage(empty);
  const container = addContainer(page.schema, page.groupKey);
  const field = addField(container.schema, container.groupKey, 'text');
  assert.equal(insertionGroupKey(field.schema, { kind: 'field', key: field.fieldKey }), container.groupKey);
  assert.equal(insertionGroupKey(field.schema), page.groupKey);
  assert.equal(insertionGroupKey(empty), undefined);
});

test('moves fields between 12-column layout containers and resizes on bounded grid steps', () => {
  const firstPage = addPage(empty);
  const secondPage = addPage(firstPage.schema);
  const added = addField(secondPage.schema, firstPage.groupKey, 'text', 'Name');
  const moved = moveFieldToGroup(added.schema, added.fieldKey, secondPage.groupKey, 0);
  assert.equal(findGroup(moved, firstPage.groupKey)?.fields.length, 0);
  assert.equal(findGroup(moved, secondPage.groupKey)?.fields[0]?.key, added.fieldKey);

  const smaller = resizeField(moved, added.fieldKey, -1);
  assert.equal(findField(smaller, added.fieldKey)?.general.width, 9);
  let bounded = smaller;
  for (let index = 0; index < 10; index += 1) bounded = resizeField(bounded, added.fieldKey, -1);
  assert.equal(findField(bounded, added.fieldKey)?.general.width, 3);
});

test('moves pages and containers without allowing cycles', () => {
  const firstPage = addPage(empty);
  const secondPage = addPage(firstPage.schema);
  const container = addContainer(firstPage.schema, firstPage.groupKey);
  const nested = addContainer(container.schema, container.groupKey);
  const movedPage = moveGroupToParent(secondPage.schema, secondPage.groupKey, null, 0);
  assert.deepEqual(movedPage.groups.map((group) => group.key), [secondPage.groupKey, firstPage.groupKey]);
  const movedContainer = moveGroupToParent(nested.schema, nested.groupKey, firstPage.groupKey, 0);
  assert.equal(groupParentKey(movedContainer, nested.groupKey), firstPage.groupKey);
  assert.equal(findGroup(movedContainer, container.groupKey)?.groups.some((group) => group.key === nested.groupKey), false);
  assert.equal(moveGroupToParent(nested.schema, container.groupKey, nested.groupKey, 0), nested.schema);
});

test('field moves use original raw insertion boundaries, including hidden fields and no-op drops', () => {
  const group = { ...createGroup('contact'), fields: ['name', 'hidden', 'email', 'phone'].map((key, index) => ({
    ...createField(key, key), sort_order: index,
  })) };
  group.fields[1]!.input.remove_field = true;
  const schema = { ...empty, groups: [group] };
  const forward = moveFieldToGroup(schema, 'name', 'contact', 2);
  assert.deepEqual(forward.groups[0]!.fields.map((field) => field.key), ['hidden', 'name', 'email', 'phone']);
  const end = moveFieldToGroup(schema, 'name', 'contact', 4);
  assert.deepEqual(end.groups[0]!.fields.map((field) => field.key), ['hidden', 'email', 'phone', 'name']);
  const backward = moveFieldToGroup(schema, 'phone', 'contact', 0);
  assert.deepEqual(backward.groups[0]!.fields.map((field) => field.key), ['phone', 'name', 'hidden', 'email']);
  assert.deepEqual(end.groups[0]!.fields.map((field) => field.sort_order), [0, 1, 2, 3]);
  assert.equal(moveFieldToGroup(schema, 'name', 'contact', 0), schema);
  assert.equal(moveFieldToGroup(schema, 'name', 'contact', 1), schema);
  assert.deepEqual(schema.groups[0]!.fields.map((field) => field.key), ['name', 'hidden', 'email', 'phone']);
});

test('group moves normalize both source and destination siblings and preserve nested contents', () => {
  const first = { ...createGroup('first'), groups: ['a', 'b', 'c'].map((key, index) => ({ ...createGroup(key), sort_order: index })) };
  first.groups[0]!.fields.push(createField('customer.email', 'Email'));
  const second = createGroup('second');
  const schema = { ...empty, groups: [first, second] };
  const moved = moveGroupToParent(schema, 'a', 'second', 0);
  assert.deepEqual(findGroup(moved, 'first')!.groups.map((group) => [group.key, group.sort_order]), [['b', 0], ['c', 1]]);
  assert.deepEqual(findGroup(moved, 'second')!.groups.map((group) => [group.key, group.sort_order]), [['a', 0]]);
  assert.equal(findGroup(moved, 'a')!.fields[0]!.key, 'customer.email');
  const reordered = moveGroupToParent(schema, 'a', 'first', 2);
  assert.deepEqual(findGroup(reordered, 'first')!.groups.map((group) => group.key), ['b', 'a', 'c']);
  assert.equal(moveGroupToParent(schema, 'a', 'first', 1), schema);
  assert.deepEqual(first.groups.map((group) => group.key), ['a', 'b', 'c']);
});

test('missing identities and malformed insertion indexes cannot mutate a schema', () => {
  const group = { ...createGroup('contact'), fields: [createField('email', 'Email')] };
  const schema = { ...empty, groups: [group, createGroup('other')] };
  for (const index of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(moveFieldToGroup(schema, 'email', 'other', index), schema);
    assert.equal(moveGroupToParent(schema, 'contact', null, index), schema);
  }
  assert.equal(moveFieldToGroup(schema, 'missing', 'other', 0), schema);
  assert.equal(moveFieldToGroup(schema, 'email', 'missing', 0), schema);
  assert.equal(moveGroupToParent(schema, 'missing', null, 0), schema);
  assert.equal(moveGroupToParent(schema, 'contact', 'missing', 0), schema);
  assert.equal(moveGroupToParent(schema, 'contact', 'contact', 0), schema);
  assert.equal(moveFieldToGroup(schema, 'email', 'other', -100).groups[1]!.fields[0]!.key, 'email');
});

test('group movement preserves Core repeat and nesting boundaries without forbidding valid stepped containers', () => {
  const repeating = { ...createGroup('repeating'), repeat: { minimum_items: 0, initial_items: 1, maximum_items: 2 } };
  const stepped = { ...createGroup('stepped'), step: { key: 'step', label: 'Step', sort_order: 0 } };
  const deep = { ...createGroup('level-one'), groups: [{ ...createGroup('level-two'), groups: [createGroup('level-three')] }] };
  const source = { ...createGroup('source'), groups: [createGroup('child')] };
  const schema = { ...empty, groups: [{ ...createGroup('page'), groups: [repeating, stepped, deep] }, source] };
  assert.equal(moveGroupToParent(schema, 'repeating', null, 1), schema);
  assert.equal(moveGroupToParent(schema, 'source', 'level-three', 0), schema);
  assert.equal(moveGroupToParent(schema, 'level-one', 'level-three', 0), schema);
  const valid = moveGroupToParent(schema, 'stepped', 'level-two', 0);
  assert.equal(groupParentKey(valid, 'stepped'), 'level-two');
  assert.deepEqual(findGroup(valid, 'stepped')!.step, stepped.step);
  const validRepeat = moveGroupToParent(schema, 'repeating', 'level-two', 0);
  assert.equal(groupParentKey(validRepeat, 'repeating'), 'level-two');
  assert.deepEqual(findGroup(validRepeat, 'repeating')!.repeat, repeating.repeat);
});

test('duplicates a field beside its source with a unique stable key', () => {
  const page = addPage(empty);
  const added = addField(page.schema, page.groupKey, 'email', 'Work email');
  const source = findField(added.schema, added.fieldKey)!;
  const duplicated = duplicateField(added.schema, added.fieldKey);
  const fields = findGroup(duplicated.schema, page.groupKey)?.fields ?? [];

  assert.deepEqual(fields.map(({ key, sort_order }) => ({ key, sort_order })), [
    { key: added.fieldKey, sort_order: 0 },
    { key: duplicated.fieldKey, sort_order: 1 },
  ]);
  assert.equal(fields[1]?.general.label, 'Work email');
  assert.notEqual(fields[1], source);
  assert.notEqual(fields[1]?.general, source.general);
});

test('applies one, two, or three column layouts to the selected container fields', () => {
  const page = addPage(empty);
  const first = addField(page.schema, page.groupKey, 'text', 'First');
  const second = addField(first.schema, page.groupKey, 'email', 'Second');

  const twoColumns = applyColumnLayout(second.schema, page.groupKey, 2);
  assert.deepEqual(findGroup(twoColumns, page.groupKey)?.fields.map((field) => field.general.width), [6, 6]);

  const threeColumns = applyColumnLayout(twoColumns, page.groupKey, 3);
  assert.deepEqual(findGroup(threeColumns, page.groupKey)?.fields.map((field) => field.general.width), [4, 4]);

  const oneColumn = applyColumnLayout(threeColumns, page.groupKey, 1);
  assert.deepEqual(findGroup(oneColumn, page.groupKey)?.fields.map((field) => field.general.width), [12, 12]);
});

test('keeps one root page while allowing a page to be removed once another exists', () => {
  const first = addPage(empty);
  assert.deepEqual(removeSelection(first.schema, { kind: 'group', key: first.groupKey }), first.schema);
  const second = addPage(first.schema);
  const removed = removeSelection(second.schema, { kind: 'group', key: first.groupKey });
  assert.equal(removed.groups.length, 1);
  assert.equal(removed.groups[0]?.key, second.groupKey);
  assert.equal(removed.groups[0]?.sort_order, 0);
  assert.equal(removed.groups[0]?.step?.sort_order, 0);
});
