import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@alumnicommons/field';
import {
  addChildGroup,
  addContainer,
  addField,
  addGroup,
  addPage,
  createGroup,
  findField,
  findGroup,
  insertionGroupKey,
  moveFieldToGroup,
  resizeField,
  moveSelection,
  storageKindForFieldType,
} from './fieldBuilderModel.ts';

const empty: FieldSchemaDefinition = { context_key: 'profile', schema_key: 'profile', revision: 'revision', groups: [] };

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
  assert.equal(storageKindForFieldType('text'), 'text');
  assert.equal(createGroup('identity').fields.length, 0);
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
