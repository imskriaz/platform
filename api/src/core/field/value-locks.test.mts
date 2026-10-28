import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition, createFieldSchemaDocument, fieldValueLockIdentity } from '@platform/field';
import { PostgreSQLFieldValueLocks, fieldValueLockedOccurrences } from './value-locks.ts';

test('first-save metadata survives resave and clearing until explicit scoped erasure', async () => {
  const locks = new PostgreSQLFieldValueLocks(); let now = 1_000; let serializations = 0;
  const markers = new Map<string, { field_id: string; occurrence_path: string[]; first_saved_at: Date }>();
  const client = { query: async (sql: string, args: unknown[] = []) => {
    if (sql.includes('pg_advisory_xact_lock')) { serializations++; return { rows: [] }; }
    if (sql.includes('SELECT clock_timestamp')) return { rows: [{ server_now: new Date(now) }] };
    if (sql.trimStart().startsWith('SELECT') && sql.includes('FROM field_value_lock')) return { rows: [...markers.values()].map((row) => ({ ...row, server_now: new Date(now) })) };
    if (sql.startsWith('INSERT INTO field_value_lock')) {
      for (const row of JSON.parse(args[5] as string)) {
        const identity = fieldValueLockIdentity(row.field_id, row.occurrence_path);
        if (!markers.has(identity)) markers.set(identity, { ...row, first_saved_at: new Date(now) });
      }
    }
    if (sql.startsWith('DELETE FROM field_value_lock')) markers.clear();
    return { rows: [] };
  } } as unknown as PoolClient;
  const owner = { context: 'profile' as const, resourceKey: '7', userId: '7' };
  const answers = [{ field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text' as const, value: 'First' }];
  await locks.record(client, owner, answers); now = 2_000;
  await locks.record(client, owner, [{ ...answers[0]!, value: 'Second' }]);
  const cleared = await locks.snapshot(client, owner, []);
  assert.equal(cleared.first_saved[fieldValueLockIdentity('11', [])], 1_000);
  assert.equal(cleared.now, 2_000); assert.equal(serializations, 2);
  await locks.erase(client, owner);
  assert.deepEqual((await locks.snapshot(client, owner, [])).first_saved, {});
  await assert.rejects(() => locks.snapshot(client, { ...owner, resourceKey: '8' }, []));
});

test('lock projection respects independent repeat occurrences and the timed deadline', () => {
  const field = { ...createFieldDefinition({ key: 'name', label: 'Name', repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 }, input: { edit_lock: 'timed', edit_lock_seconds: 1 } }), id: '11' };
  const schema = { ...createFieldSchemaDocument({ context_key: 'post', schema_key: 'page', groups: [createFieldGroupDefinition({ key: 'details', label: 'Details', fields: [field] })] }), revision: 'A'.repeat(43) };
  const first = ['123e4567-e89b-12d3-a456-426614174000']; const second = ['123e4567-e89b-12d3-a456-426614174001'];
  const answers = [first, second].map((occurrence_path) => ({ field_id: '11', field_key: 'name', occurrence_path, value_kind: 'text' as const, value: 'Saved' }));
  const persisted = { now: 2_000, first_saved: { [fieldValueLockIdentity('11', first)]: 1_000, [fieldValueLockIdentity('11', second)]: 1_500 }, answers };
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted), [{ field_key: 'name', occurrence_path: first }]);
  persisted.now = 2_500;
  assert.equal(fieldValueLockedOccurrences(schema, persisted).length, 2);
  persisted.answers = [];
  persisted.now = 2_000;
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted), [{ field_key: 'name', occurrence_path: first }]);
  assert.deepEqual(persisted.answers, [], 'Marker metadata must not recreate removed repeat values.');
});

test('absent-value tombstones project first-save and conditional timed locks without restoring answers', () => {
  const locked = { ...createFieldDefinition({ key: 'locked', label: 'Locked', input: { edit_lock: 'after_first_save' } }), id: '11' };
  const timed = { ...createFieldDefinition({ key: 'timed', label: 'Timed', input: { edit_lock: 'timed', edit_lock_seconds: 1 } }), id: '12' };
  const trigger = { ...createFieldDefinition({ key: 'trigger', label: 'Trigger' }), id: '13' };
  const conditional = { ...createFieldDefinition({ key: 'conditional', label: 'Conditional', conditions: [{ key: 'lock', match: 'all',
    rules: [{ field_key: 'trigger', operator: 'equals', value: 'yes' }], impacts: [{ setting: 'input.edit_lock', value: 'after_first_save' }] }] }), id: '14' };
  const schema = { ...createFieldSchemaDocument({ context_key: 'post', schema_key: 'page', groups: [createFieldGroupDefinition({ key: 'details', label: 'Details', fields: [locked, timed, trigger, conditional] })] }), revision: 'A'.repeat(43) };
  const persisted = { now: 1_999, first_saved: Object.fromEntries(['11', '12', '14'].map((id) => [fieldValueLockIdentity(id, []), 1_000])),
    answers: [{ field_id: '13', field_key: 'trigger', occurrence_path: [], value_kind: 'text' as const, value: 'yes' }] };
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted), [{ field_key: 'locked', occurrence_path: [] }, { field_key: 'conditional', occurrence_path: [] }]);
  persisted.now = 2_000;
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted), [{ field_key: 'locked', occurrence_path: [] }, { field_key: 'timed', occurrence_path: [] }, { field_key: 'conditional', occurrence_path: [] }]);
  persisted.answers[0]!.value = 'no';
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted), [{ field_key: 'locked', occurrence_path: [] }, { field_key: 'timed', occurrence_path: [] }]);
  assert.equal(persisted.answers.length, 1);
  assert.equal(schema.groups[0]!.fields[3]!.input.edit_lock, 'none');
});

test('lock metadata excludes removed identities, foreign fields, malformed paths and private occurrences', () => {
  const fields = [
    { ...createFieldDefinition({ key: 'restored', label: 'New identity', input: { edit_lock: 'after_first_save' } }), id: '21' },
    { ...createFieldDefinition({ key: 'current', label: 'Current', input: { edit_lock: 'after_first_save' } }), id: '12' },
    { ...createFieldDefinition({ key: 'hidden', label: 'Hidden', input: { edit_lock: 'after_first_save', remove_field: true } }), id: '13' },
    { ...createFieldDefinition({ key: 'redacted', label: 'Redacted', input: { edit_lock: 'after_first_save', redact: true } }), id: '14' },
    { ...createFieldDefinition({ key: 'audience', label: 'Audience', input: { edit_lock: 'after_first_save' }, visibility: [{ audience: 'role', values: ['admin'], access: 'hidden' }] }), id: '15' },
    { ...createFieldDefinition({ key: 'conditional', label: 'Conditional', input: { edit_lock: 'after_first_save' }, conditions: [{ key: 'hide', match: 'all',
      rules: [{ field_key: 'trigger', operator: 'equals', value: 'hide' }], impacts: [{ setting: 'display.visible', value: false }] }] }), id: '16' },
    { ...createFieldDefinition({ key: 'trigger', label: 'Trigger' }), id: '17' },
    { ...createFieldDefinition({ key: 'credential', label: 'Credential', field_type: 'password', input: { edit_lock: 'after_first_save' } }), id: '18' },
    { ...createFieldDefinition({ key: 'internal', label: 'Internal', field_type: 'hidden', input: { edit_lock: 'after_first_save' } }), id: '19' },
    { ...createFieldDefinition({ key: 'secret', label: 'Secret', input: { edit_lock: 'after_first_save', password: true } }), id: '20' },
  ];
  const schema = { ...createFieldSchemaDocument({ context_key: 'post', schema_key: 'page', groups: [createFieldGroupDefinition({ key: 'details', label: 'Details', fields })] }), revision: 'A'.repeat(43) };
  const first_saved = Object.fromEntries(['11', '12', '13', '14', '15', '16', '18', '19', '20', '999'].map((id) => [fieldValueLockIdentity(id, []), 1_000]));
  first_saved[fieldValueLockIdentity('12', ['123e4567-e89b-12d3-a456-426614174000'])] = 1_000;
  first_saved[fieldValueLockIdentity('12', ['invalid'])] = 1_000;
  first_saved['invalid JSON'] = 1_000;
  const persisted = { now: 2_000, first_saved, answers: [
    { field_id: '17', field_key: 'trigger', occurrence_path: [], value_kind: 'text' as const, value: 'hide' },
    { field_id: '999', field_key: 'trigger', occurrence_path: [], value_kind: 'text' as const, value: 'show' },
  ] };
  assert.deepEqual(fieldValueLockedOccurrences(schema, persisted, { roles: ['admin'] }), [{ field_key: 'current', occurrence_path: [] }]);
  assert.deepEqual(fieldValueLockedOccurrences({ ...schema, groups: [] }, persisted), []);
});
