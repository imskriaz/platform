import assert from 'node:assert/strict';
import test from 'node:test';
import { processFieldSubmission, type FieldDefinition, type FieldSchemaDefinition } from '@platform/field';
import {
  decodeFieldValueKey,
  fieldValueAnswers,
  encodeFieldValueKey,
  fieldOccurrenceScope,
  groupOccurrenceScope,
  reconcileFormOccurrences,
  removeOccurrenceScopes,
  removeOccurrenceValues,
} from './form-occurrences.ts';

const pageKey = 'page';
const containerKey = 'employment';
const jobKey = 'job_title';
const skillKey = 'skills';

test('creates stable bounded occurrences for descendant Containers and fields', () => {
  const schema = repeatSchema();
  let sequence = 0;
  const createId = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;
  const first = reconcileFormOccurrences(schema, {}, {}, createId);
  const containerScope = groupOccurrenceScope([pageKey, containerKey], []);
  assert.equal(first[containerScope]?.length, 2);

  const containerId = first[containerScope]![0]!;
  const fieldScope = fieldOccurrenceScope([pageKey, containerKey, skillKey], [containerId]);
  assert.equal(first[fieldScope]?.length, 1);
  assert.equal(reconcileFormOccurrences(schema, first, {}, createId), first);
});

test('uses deterministic fallback occurrence ids when no generator is supplied', () => {
  const schema = repeatSchema();
  const first = reconcileFormOccurrences(schema, {}, {});
  assert.deepEqual(
    first,
    reconcileFormOccurrences(schema, {}, {}),
  );
  const answers = first[groupOccurrenceScope([pageKey, containerKey], [])]!.map((id) => ({ field_key: jobKey, occurrence_path: [id], value: 'Job' }));
  assert.equal(processFieldSubmission(schema, answers).length, 2);
  const restored = { [encodeFieldValueKey(jobKey, ['00000000-0000-4000-8000-000000000001'])]: 'Saved' };
  const expanded = reconcileFormOccurrences(schema, {}, restored);
  const ids = Object.values(expanded).flat();
  assert.equal(new Set(ids).size, ids.length);
});

test('restores occurrence identity from existing values and removes only the selected branch', () => {
  const containerId = 'd44a97a4-152d-44f7-b285-e023339a6c20';
  const nestedId = '2a3887c8-cac8-4ae0-8cea-4ae196deecf0';
  const otherId = 'eaf992f2-1279-44c4-b5ad-d6f973f142db';
  const values = {
    [encodeFieldValueKey(jobKey, [containerId])]: 'Engineer',
    [encodeFieldValueKey(skillKey, [containerId, nestedId])]: ['TypeScript', 'PostgreSQL'],
    [encodeFieldValueKey(jobKey, [otherId])]: 'Designer',
  };
  const state = reconcileFormOccurrences(repeatSchema(), {}, values);
  assert.deepEqual(state[groupOccurrenceScope([pageKey, containerKey], [])], [containerId, otherId]);
  assert.deepEqual(state[fieldOccurrenceScope([pageKey, containerKey, skillKey], [containerId])], [nestedId]);

  const remaining = removeOccurrenceValues(values, containerId);
  assert.deepEqual(remaining, { [encodeFieldValueKey(jobKey, [otherId])]: 'Designer' });
  const scopes = removeOccurrenceScopes(state, containerId);
  assert.equal(scopes[fieldOccurrenceScope([pageKey, containerKey, skillKey], [containerId])], undefined);
});

test('keeps checkbox arrays as one value distinct from occurrence paths', () => {
  const occurrenceId = 'd44a97a4-152d-44f7-b285-e023339a6c20';
  const valueKey = encodeFieldValueKey(skillKey, [occurrenceId]);
  assert.deepEqual(decodeFieldValueKey(valueKey), { fieldKey: skillKey, occurrencePath: [occurrenceId] });
  assert.deepEqual(decodeFieldValueKey(skillKey), { fieldKey: skillKey, occurrencePath: [] });
});

function repeatSchema(): FieldSchemaDefinition {
  return {
    context_key: 'form',
    schema_key: 'employment-history',
    revision: 'A'.repeat(43),
    groups: [{
      key: pageKey,
      label: 'Experience',
      description: '',
      sort_order: 0,
      step: { key: 'experience', label: 'Experience', sort_order: 0 },
      groups: [{
        key: containerKey,
        label: 'Employment',
        description: '',
        sort_order: 0,
        repeat: { minimum_items: 1, initial_items: 2, maximum_items: 4 },
        groups: [],
        fields: [
          field(jobKey, 0),
          field(skillKey, 1, { minimum_items: 0, initial_items: 1, maximum_items: 3 }),
        ],
      }],
      fields: [],
    }],
  };
}

function field(
  key: string,
  sortOrder: number,
  repeat?: FieldDefinition['repeat'],
): FieldDefinition {
  return {
    key,
    field_type: 'text',
    value_kind: 'text',
    sort_order: sortOrder,
    general: {
      label: key,
      render_type: 'text_input',
      description: '',
      placeholder: '',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
    },
    input: {
      required: false,
      mask: '',
      read_only: false,
      password: false,
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
    },
    conditions: [],
    visibility: [],
    ...(repeat ? { repeat } : {}),
  };
}

test('field answer conversion preserves empty, false and repeated values and omits only undefined', () => {
  assert.deepEqual(fieldValueAnswers({ empty: '', omitted: undefined, flag: false, [encodeFieldValueKey('choice', ['row'])]: ['বাংলা'] }), [
    { field_key: 'empty', occurrence_path: [], value: '' },
    { field_key: 'flag', occurrence_path: [], value: false },
    { field_key: 'choice', occurrence_path: ['row'], value: ['বাংলা'] },
  ]);
});
