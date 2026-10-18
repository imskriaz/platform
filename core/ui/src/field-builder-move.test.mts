import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition, findField, findGroup, type FieldSchemaDefinition } from '@platform/field';
import { fieldMoveTargets, initialFieldMoveTarget, moveSelectionToPosition, nextFieldMoveTarget } from './field-builder-move.ts';

function fixture(): FieldSchemaDefinition {
  const field = createFieldDefinition({ key: 'private_file', label: 'Authored বাংলা', field_type: 'file' });
  field.id = '123';
  field.repeat = { minimum_items: 0, initial_items: 1, maximum_items: 3 };
  field.input.edit_lock = 'timed';
  field.input.edit_lock_seconds = 60;
  field.visibility = [{ audience: 'role', values: ['member'], access: 'read_only' }];
  field.options = { type: 'query', provider_key: 'approved', query: { resource: 'posts', label_field: 'title', value_field: 'id', limit: 5 } };
  field.conditions = [{ key: 'conditional', match: 'any', rules: [{ field_key: 'name', operator: 'is_not_empty' }], impacts: [{ setting: 'input.required', value: true }] }];
  return {
    context_key: 'form', schema_key: 'application', revision: 'r'.repeat(43), groups: [
      createFieldGroupDefinition({ key: 'first', label: 'First', fields: [field, createFieldDefinition({ key: 'name', label: 'Name' })], groups: [createFieldGroupDefinition({ key: 'container', label: 'Nested', groups: [createFieldGroupDefinition({ key: 'deep', label: 'Deep' })] })] }),
      createFieldGroupDefinition({ key: 'second', label: 'Second' }),
    ],
  };
}

test('keyboard moves preserve authored settings, identities and every shared consumer context', () => {
  for (const context_key of ['form', 'profile', 'post']) {
    const schema = { ...fixture(), context_key };
    const before = structuredClone(schema);
    const selection = { kind: 'field', key: 'private_file' } as const;
    const targets = fieldMoveTargets(schema, selection);
    assert.equal(targets[initialFieldMoveTarget(schema, selection, targets)]!.parentKey, 'first');
    const destination = targets.find((target) => target.parentKey === 'deep');
    assert.ok(destination);
    const moved = moveSelectionToPosition(schema, selection, destination.parentKey, destination.index);
    assert.equal(findGroup(moved, 'first')!.fields.some((field) => field.key === 'private_file'), false);
    assert.deepEqual(findField(moved, selection.key), findField(schema, selection.key));
    assert.equal(moved.context_key, context_key);
    assert.equal(moved.revision, schema.revision);
    assert.equal(destination.pageKey, 'first');
    assert.deepEqual(schema, before);
    const crossPage = targets.find((target) => target.parentKey === 'second');
    assert.ok(crossPage);
    assert.equal(crossPage.pageKey, 'second');
    assert.equal(findGroup(moveSelectionToPosition(schema, selection, crossPage.parentKey, crossPage.index), 'second')!.fields[0]!.id, '123');
  }
});

test('moving fields and pages uses final sibling positions in both directions', () => {
  const schema = fixture();
  const field = { kind: 'field', key: 'private_file' } as const;
  const moved = moveSelectionToPosition(schema, field, 'first', 1);
  assert.deepEqual(findGroup(moved, 'first')!.fields.map((item) => item.key), ['name', 'private_file']);
  assert.deepEqual(findGroup(moveSelectionToPosition(moved, field, 'first', 0), 'first')!.fields.map((item) => item.key), ['private_file', 'name']);
  const page = { kind: 'group', key: 'first' } as const;
  const reordered = moveSelectionToPosition(schema, page, null, 1);
  assert.deepEqual(reordered.groups.map((item) => item.key), ['second', 'first']);
  assert.deepEqual(moveSelectionToPosition(reordered, page, null, 0).groups.map((item) => item.key), ['first', 'second']);
  assert.equal(moveSelectionToPosition(schema, field, 'first', 0), schema);
});

test('container destinations exclude cycles, excessive depth and root repeaters', () => {
  const schema = fixture();
  const selection = { kind: 'group', key: 'container' } as const;
  const targets = fieldMoveTargets(schema, selection);
  assert.ok(targets.some((target) => target.parentKey === 'second'));
  assert.ok(!targets.some((target) => ['container', 'deep'].includes(target.parentKey ?? '')));
  findGroup(schema, 'deep')!.groups = [createFieldGroupDefinition({ key: 'maximum_depth', label: 'Maximum' })];
  assert.ok(!fieldMoveTargets(schema, { kind: 'group', key: 'second' }).some((target) => target.parentKey === 'maximum_depth'));
  findGroup(schema, 'container')!.repeat = { minimum_items: 0, initial_items: 1, maximum_items: 5 };
  assert.ok(!fieldMoveTargets(schema, selection).some((target) => target.parentKey === null));
  assert.equal(moveSelectionToPosition(schema, selection, null, 0), schema);
  assert.equal(moveSelectionToPosition(schema, selection, 'deep', 0), schema);
});

test('missing and malformed destinations do not mutate the committed definition', () => {
  const schema = fixture();
  assert.deepEqual(fieldMoveTargets(schema, { kind: 'field', key: 'missing' }), []);
  assert.deepEqual(fieldMoveTargets(schema, { kind: 'group', key: 'missing' }), []);
  for (const selection of [{ kind: 'field', key: 'private_file' }, { kind: 'group', key: 'container' }] as const) {
    for (const index of [-1, NaN, Infinity, 0.5]) assert.equal(moveSelectionToPosition(schema, selection, 'second', index), schema);
    assert.equal(moveSelectionToPosition(schema, selection, 'missing', 0), schema);
  }
  assert.equal(moveSelectionToPosition(schema, { kind: 'field', key: 'private_file' }, null, 0), schema);
});

test('keyboard navigation stays bounded and Home/End reaches cross-page destinations', () => {
  assert.equal(nextFieldMoveTarget(0, 'ArrowUp', 4), 0);
  assert.equal(nextFieldMoveTarget(3, 'ArrowDown', 4), 3);
  assert.equal(nextFieldMoveTarget(1, 'ArrowRight', 4), 2);
  assert.equal(nextFieldMoveTarget(1, 'ArrowLeft', 4), 0);
  assert.equal(nextFieldMoveTarget(2, 'Home', 4), 0);
  assert.equal(nextFieldMoveTarget(0, 'End', 4), 3);
  assert.equal(nextFieldMoveTarget(1, 'Enter', 4), 1);
  assert.equal(nextFieldMoveTarget(0, 'End', 0), 0);
});
