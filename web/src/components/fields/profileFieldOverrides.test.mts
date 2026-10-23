import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@platform/field';
import { createField, createGroup } from '@platform/field';
import { inheritedProfileDraft, mergeInheritedProfileDraft, profileFieldOverrides } from './profileFieldOverrides.ts';

function schema(): FieldSchemaDefinition {
  const group = createGroup('identity', 'Identity');
  return {
    context_key: 'profile',
    schema_key: 'default',
    revision: 'revision',
    groups: [{ ...group, fields: [createField('job_title', 'Job title')] }],
  };
}

test('stores only mutable Network differences and removes reset values', () => {
  const platform = schema();
  const effective = structuredClone(platform);
  effective.groups[0]!.fields[0]!.general.label = 'Current role';
  effective.groups[0]!.fields[0]!.input.read_only = true;
  effective.groups[0]!.description = 'Public identity details';

  assert.deepEqual(Object.keys(profileFieldOverrides(platform, effective).fields.job_title ?? {}).sort(), ['general', 'input']);
  assert.deepEqual(profileFieldOverrides(platform, effective).groups.identity, {
    description: 'Public identity details',
  });
  assert.deepEqual(profileFieldOverrides(platform, platform), { fields: {}, groups: {} });
});

test('Network conditions master override retains rule configuration and resets independently', () => {
  const platform = schema();
  const effective = structuredClone(platform);
  effective.groups[0]!.fields[0]!.conditions_enabled = false;
  assert.deepEqual(profileFieldOverrides(platform, effective).fields.job_title, { conditions_enabled: false });
  effective.groups[0]!.fields[0]!.conditions_enabled = true;
  assert.deepEqual(profileFieldOverrides(platform, effective).fields.job_title, { conditions_enabled: true });
  delete effective.groups[0]!.fields[0]!.conditions_enabled;
  assert.deepEqual(profileFieldOverrides(platform, effective), { fields: {}, groups: {} });
});

test('inherited editing preserves owned definitions and references without exposing their controls', () => {
  const inherited = schema();
  const owned = { ...createGroup('network_details', 'Network details'), fields: [createField('network_role', 'Network role')] };
  const effective = { ...inherited, groups: [...inherited.groups, owned] };
  const projected = inheritedProfileDraft(effective, inherited);
  assert.deepEqual(projected.groups.map((group) => group.key), ['identity']);
  const edited = structuredClone(projected);
  edited.groups[0]!.fields[0]!.general.label = 'Current role';
  edited.groups[0]!.fields[0]!.suggestions = { enabled: false, mode: 'auto_fill', source: { type: 'custom', entries: [] }, mappings: [{ source_field: 'role', target_field_key: 'network_role' }] };
  const merged = mergeInheritedProfileDraft(effective, inherited, edited);
  assert.strictEqual(merged.groups[1], owned);
  assert.equal(merged.groups[0]!.fields[0]!.general.label, 'Current role');
  assert.deepEqual(merged.groups[0]!.fields[0]!.suggestions?.mappings, edited.groups[0]!.fields[0]!.suggestions?.mappings);
  assert.deepEqual(Object.keys(profileFieldOverrides(inherited, merged).fields), ['job_title']);
  assert.deepEqual(mergeInheritedProfileDraft(effective, inherited, { ...edited, groups: [] }), effective);
  assert.deepEqual(mergeInheritedProfileDraft(effective, inherited, { ...edited, groups: [{ ...owned, label: 'Unowned edit' }] }), effective);
});
