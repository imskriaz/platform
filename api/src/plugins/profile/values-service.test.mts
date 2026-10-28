import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProfileFieldSchema } from '@platform/api-client';
import type { FieldDefinition, FieldValue } from '@platform/field';
import { FieldRuntime } from '../../core/field/runtime.ts';
import { ProfileValuesForbiddenError, ProfileValuesService } from './values-service.ts';
import { profileValuesRevision, type ProfileValueRow } from './values-repository.ts';
import { fieldValueLockIdentity, type NormalizedFieldSubmissionAnswer } from '@platform/field';

const tenant = { network_id: '1', site_id: '2' } as never;
const actor = { userId: '7', platformAdmin: false, networkAdmin: false, siteAdmin: false };

function field(id: string, key: string, input: Partial<FieldDefinition['input']> = {}): FieldDefinition {
  return {
    id, key, field_type: 'text', value_kind: 'text', sort_order: 0,
    general: { label: key, render_type: 'text_input', description: '', placeholder: '', description_placement: 'after', size: 'medium', label_visibility: 'visible', width: 12, break_before: false },
    input: { required: false, mask: '', read_only: false, password: false, edit_lock: 'none', moderation: false, remove_field: false, redact: false, ...input },
    conditions: [], visibility: [],
  } as FieldDefinition;
}

function schema(fields: FieldDefinition[]): ProfileFieldSchema {
  return {
    context_key: 'profile', schema_key: 'default', revision: 'A'.repeat(43),
    groups: [{ id: '10', key: 'identity', label: 'Identity', description: '', sort_order: 0, groups: [], fields }],
  } as ProfileFieldSchema;
}

function row(fieldId: string, key: string, value: string): ProfileValueRow {
  return { field_id: fieldId, field_key: key, occurrence_path: [], value_kind: 'text', value_text: value, value_integer: null, value_decimal: null, value_boolean: null, value_timestamp: null, value_json: null, updated_at: new Date('2026-08-01T00:00:00.000Z') };
}

function service(definition: ProfileFieldSchema, rows: ProfileValueRow[]) {
  const calls: { fieldIds: readonly string[]; values: readonly unknown[] }[] = [];
  const markers: Record<string, number> = {};
  const locks = {
    serialize: async () => {},
    snapshot: async (_client: unknown, _owner: unknown, answers: readonly NormalizedFieldSubmissionAnswer[]) => ({ now: 2_000, first_saved: { ...markers }, answers }),
    record: async (_client: unknown, _owner: unknown, answers: readonly NormalizedFieldSubmissionAnswer[]) => { for (const answer of answers) if (answer.field_id) markers[fieldValueLockIdentity(answer.field_id, answer.occurrence_path)] ??= 1_000; },
    erase: async () => { for (const key of Object.keys(markers)) delete markers[key]; },
  };
  const repository = {
    read: async () => rows,
    erase: async () => {
      const count = rows.length;
      rows.length = 0;
      return count;
    },
    replace: async (_client: never, _actor: string, fieldIds: readonly string[], values: readonly { field_id?: string; field_key: string; occurrence_path: string[]; value: FieldValue }[]) => {
      calls.push({ fieldIds, values });
      for (const id of fieldIds) {
        for (let index = rows.length - 1; index >= 0; index -= 1) if (rows[index]?.field_id === id) rows.splice(index, 1);
      }
      for (const value of values) {
        if (!value.field_id) continue;
        rows.push(row(value.field_id, value.field_key, String(value.value)));
      }
    },
  };
  const result = new ProfileValuesService(
    { getEffective: async () => definition },
    new FieldRuntime(),
    { resolve: async () => ({ context: { roles: [], member_types: [], user_memberships: [] }, networkMember: true }) },
    repository,
    async (_context, operation) => operation({} as never),
    undefined,
    async (_context, operation) => operation({} as never),
    locks,
  );
  return { result, calls, markers };
}

test('self reads project the schema and values to the caller audience', async () => {
  const definition = schema([field('11', 'bio'), field('12', 'secret', { password: true })]);
  const { result } = service(definition, [row('11', 'bio', 'Hello'), row('12', 'secret', 'Do not expose')]);
  const values = await result.get(tenant, actor);
  assert.deepEqual(values.answers, [{ field_key: 'bio', occurrence_path: [], value: 'Hello' }]);
  assert.equal(values.schema.groups[0]?.fields.some((candidate) => candidate.key === 'secret'), false);
  assert.equal(values.revision, profileValuesRevision(definition.revision, [row('11', 'bio', 'Hello'), row('12', 'secret', 'Do not expose')]));
});

test('self updates reject read-only fields and only replace addressed field identities', async () => {
  const definition = schema([field('11', 'bio'), field('12', 'locked', { read_only: true })]);
  const rows = [row('11', 'bio', 'Hello'), row('12', 'locked', 'Keep')];
  const { result, calls } = service(definition, rows);
  const revision = profileValuesRevision(definition.revision, rows);
  await result.replace(tenant, actor, { revision, answers: [{ field_key: 'bio', occurrence_path: [], value: 'Updated' }] });
  assert.deepEqual(calls[0]?.fieldIds, ['11']);
  assert.equal(rows.some((value) => value.field_id === '12'), true);
  await assert.rejects(
    () => result.replace(tenant, actor, { revision: profileValuesRevision(definition.revision, rows), answers: [{ field_key: 'locked', occurrence_path: [], value: 'Nope' }] }),
    ProfileValuesForbiddenError,
  );
});

test('Profile export is audience-safe and erasure is revision-bound to Profile-owned values', async () => {
  const definition = schema([field('11', 'bio')]);
  const rows = [row('11', 'bio', 'Hello')];
  const { result } = service(definition, rows);
  const exported = await result.export(tenant, actor);
  assert.deepEqual(exported.profile.answers, [{ field_key: 'bio', occurrence_path: [], value: 'Hello' }]);
  assert.match(exported.exported_at, /^2026-/u);
  const revision = profileValuesRevision(definition.revision, rows);
  const erased = await result.erase(tenant, actor, revision);
  assert.equal(erased.erased_field_count, 1);
  assert.deepEqual(rows, []);
  await assert.rejects(() => result.erase(tenant, actor, revision));
});

test('Profile first-save locks survive reload, unchanged saves and explicit privacy erasure', async () => {
  const definition = schema([field('11', 'bio', { edit_lock: 'after_first_save' }), field('12', 'other')]);
  const rows: ProfileValueRow[] = [];
  const { result, markers } = service(definition, rows);
  const initial = await result.get(tenant, actor);
  const saved = await result.replace(tenant, actor, { revision: initial.revision, answers: [{ field_key: 'bio', occurrence_path: [], value: 'First' }] });
  assert.deepEqual(saved.locked_occurrences, [{ field_key: 'bio', occurrence_path: [] }]);
  assert.equal(markers[fieldValueLockIdentity('11', [])], 1_000);
  const unchanged = await result.replace(tenant, actor, { revision: saved.revision, answers: [{ field_key: 'bio', occurrence_path: [], value: 'First' }, { field_key: 'other', occurrence_path: [], value: 'Updated' }] });
  await assert.rejects(() => result.replace(tenant, actor, { revision: unchanged.revision, answers: [{ field_key: 'bio', occurrence_path: [], value: 'Changed' }] }));
  await result.erase(tenant, actor, unchanged.revision);
  assert.deepEqual(markers, {});
});
