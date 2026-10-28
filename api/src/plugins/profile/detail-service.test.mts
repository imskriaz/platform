import assert from 'node:assert/strict';
import test from 'node:test';
import { FieldRuntime } from '../../core/field/runtime.ts';
import type { ProfileFieldSchema } from '@platform/api-client';
import { MemberProfileService } from './detail-service.ts';

const tenant = { network_id: '1', site_id: '2' } as never;

function schema(): ProfileFieldSchema {
  return {
    context_key: 'profile',
    schema_key: 'default',
    revision: 'A'.repeat(43),
    groups: [{
      id: '10', key: 'identity', label: 'Identity', description: '', sort_order: 0, groups: [],
      fields: [
        field('11', 'bio', 'Biography', 'text'),
        { ...field('12', 'secret', 'Secret', 'text'), input: { ...field('12', 'secret', 'Secret', 'text').input, password: true } },
        { ...field('13', 'staff_note', 'Staff note', 'text'), visibility: [{ audience: 'role' as const, values: ['user'], access: 'hidden' as const }] },
      ],
  }],
  };
}

function field(id: string, key: string, label: string, fieldType: 'text') {
  return {
    id, key, field_type: fieldType, value_kind: 'text' as const, sort_order: 0,
    general: { label, render_type: 'text_input' as const, description: '', placeholder: '', description_placement: 'after' as const, size: 'medium' as const, label_visibility: 'visible' as const, width: 12 as const, break_before: false },
    input: { required: false, mask: '', read_only: false, password: false, edit_lock: 'none' as const, redact: false, moderation: false, remove_field: false },
    conditions: [], visibility: [],
  };
}

test('projects only active, audience-visible typed Profile values', async () => {
  const runtime = new FieldRuntime();
  const resolvedKeys: string[] = [];
  const service = new MemberProfileService(
    { getEffective: async () => schema() },
    { resolve: async () => ({ context: { roles: ['user'], member_types: [], user_memberships: [] }, networkMember: true }) },
    { resolveState: async (definition, values, ...context) => {
      resolvedKeys.push(definition.key);
      assert.equal(Object.hasOwn(values, 'secret'), false, 'private values never enter public projection hooks');
      return runtime.resolveState(definition, values, ...context);
    } },
    { get: async () => ({ member: { id: '7', network_id: '1', display_name: 'Member', member_slug: 'member' }, values: [
      { field_id: '11', occurrence_path: [], value_kind: 'text', value_text: 'Hello', value_integer: null, value_decimal: null, value_boolean: null, value_timestamp: null, value_json: null },
      { field_id: '12', occurrence_path: [], value_kind: 'text', value_text: 'Do not expose', value_integer: null, value_decimal: null, value_boolean: null, value_timestamp: null, value_json: null },
      { field_id: '13', occurrence_path: [], value_kind: 'text', value_text: 'Staff only', value_integer: null, value_decimal: null, value_boolean: null, value_timestamp: null, value_json: null },
    ] }) },
    async (_context, operation) => operation({} as never),
  );
  const result = await service.get(tenant, { userId: '7', platformAdmin: false, networkAdmin: false, siteAdmin: false }, '7');
  assert.deepEqual(result.fields, [{ field_key: 'bio', label: 'Biography', occurrence_path: [], value: 'Hello' }]);
  assert.deepEqual(resolvedKeys, ['bio', 'staff_note']);
});

test('rejects malformed or missing member identifiers before exposing data', async () => {
  let reads = 0;
  const service = new MemberProfileService(
    { getEffective: async () => schema() },
    { resolve: async () => ({ context: {}, networkMember: true }) },
    new FieldRuntime(),
    { get: async () => { reads += 1; return undefined; } },
    async (_context, operation) => operation({} as never),
  );
  await assert.rejects(() => service.get(tenant, { userId: '7', platformAdmin: false, networkAdmin: false, siteAdmin: false }, '0'));
  await assert.rejects(() => service.get(tenant, { userId: '7', platformAdmin: false, networkAdmin: false, siteAdmin: false }, '7'));
  assert.equal(reads, 1);
});
