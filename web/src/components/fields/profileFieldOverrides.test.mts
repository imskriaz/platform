import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldSchemaDefinition } from '@alumnicommons/field';
import { createField, createGroup } from './fieldBuilderModel.ts';
import { profileFieldOverrides } from './profileFieldOverrides.ts';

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
