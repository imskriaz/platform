import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@alumnicommons/field-engine';
import { addChildGroup, addField, addGroup, createGroup, moveSelection, storageKindForFieldType } from './fieldBuilderModel.ts';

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
  assert.equal(storageKindForFieldType('date'), 'timestamp');
  assert.equal(storageKindForFieldType('text'), 'text');
  assert.equal(createGroup('identity').fields.length, 0);
});
