import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldGroupPageFromRows, type FieldGroupRow } from './repository.ts';

const group: FieldGroupRow = {
  id: '7', parent_group_id: '', context_key: 'profile', schema_key: 'default',
  group_key: 'identity', group_label: 'Identity', field_id: '11',
  field_key: 'graduation_year', field_label: 'Graduation year', field_type: 'integer',
  is_required: true, is_searchable: true, sort_order: 1,
};

test('groups active field rows into the generated field schema contract', () => {
  assert.deepEqual(fieldGroupPageFromRows([
    group,
    { ...group, field_id: '12', field_key: 'course', field_label: 'Course',
      field_type: 'text', is_required: false, sort_order: 2 },
  ], '1', { limit: 100, offset: 0 }), {
    items: [{
      id: '7', context_key: 'profile', schema_key: 'default', group_key: 'identity',
      label: 'Identity', fields: [
        {
          id: '11', field_group_id: '7', field_key: 'graduation_year',
          label: 'Graduation year', field_type: 'integer', is_required: true,
          is_searchable: true, sort_order: 1,
        },
        {
          id: '12', field_group_id: '7', field_key: 'course', label: 'Course',
          field_type: 'text', is_required: false, is_searchable: true, sort_order: 2,
        },
      ],
    }],
    page: { limit: 100, offset: 0, total: 1 },
  });
});

test('keeps an empty field array and an explicit parent only when present', () => {
  const row = {
    ...group, id: '8', parent_group_id: '7', field_id: '', field_key: '', field_label: '',
    field_type: '', is_required: false, is_searchable: false, sort_order: 0,
  };
  assert.deepEqual(fieldGroupPageFromRows([row], '1', { limit: 20, offset: 5 }).items[0], {
    id: '8', parent_group_id: '7', context_key: 'profile', schema_key: 'default',
    group_key: 'identity', label: 'Identity', fields: [],
  });
});

test('fails closed when joined rows disagree about their group', () => {
  assert.throws(() => fieldGroupPageFromRows([
    group,
    { ...group, field_id: '12', group_label: 'Changed' },
  ], '1', { limit: 100, offset: 0 }));
});
