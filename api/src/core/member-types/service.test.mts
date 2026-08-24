import assert from 'node:assert/strict';
import test from 'node:test';
import { MemberTypeConflictError } from './errors.ts';
import { resolveEffectiveMemberTypes } from './repository.ts';
import { MemberTypeService } from './service.ts';
import type { DefinedMemberType, MemberTypeDefinition, MemberTypeRepository } from './types.ts';

const platformType: DefinedMemberType = {
  member_type_key: 'alumni',
  scope_type: 'platform',
  definition_state: 'defined',
  singular_name: 'Alumnus',
  plural_name: 'Alumni',
  description: '',
  status: 'active',
  allow_self_selection: true,
  directory_visibility: 'visible',
  directory_filterable: true,
  is_default: true,
  sort_order: 10,
  assignment_count: 0,
  revision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
};

test('Network definitions replace or disable inherited Platform member types', () => {
  const networkOverride: MemberTypeDefinition = {
    ...platformType,
    scope_type: 'network',
    network_id: '7',
    singular_name: 'Graduate',
    plural_name: 'Graduates',
    is_default: false,
  };
  assert.deepEqual(resolveEffectiveMemberTypes([platformType], [networkOverride]), [{
    ...networkOverride,
    source_scope: 'network',
    inherited: false,
    network_id: undefined,
    scope_type: undefined,
  }].map(({ network_id: _networkId, scope_type: _scopeType, ...value }) => value));

  assert.deepEqual(resolveEffectiveMemberTypes([platformType], [{
    member_type_key: 'alumni', scope_type: 'network', network_id: '7', definition_state: 'deleted',
    assignment_count: 0, revision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  }]), []);
});

test('nearest child member type directive wins and child extras flow downward', () => {
  const parentOverride: MemberTypeDefinition = {
    ...platformType,
    scope_type: 'network',
    network_id: '7',
    singular_name: 'Graduate',
    plural_name: 'Graduates',
    is_default: false,
  };
  const childExtra: MemberTypeDefinition = {
    ...platformType,
    member_type_key: 'student',
    scope_type: 'network',
    network_id: '8',
    singular_name: 'Student',
    plural_name: 'Students',
    is_default: false,
  };
  const result = resolveEffectiveMemberTypes(
    [platformType],
    [parentOverride, childExtra],
    '8',
  );

  assert.deepEqual(result.map((definition) => [
    definition.member_type_key,
    definition.singular_name,
    definition.inherited,
  ]), [
    ['alumni', 'Graduate', true],
    ['student', 'Student', false],
  ]);
});

test('the nearest declared default is the only effective default', () => {
  const childDefault: DefinedMemberType = {
    ...platformType,
    member_type_key: 'student',
    scope_type: 'network',
    network_id: '8',
    singular_name: 'Student',
    plural_name: 'Students',
  };
  const result = resolveEffectiveMemberTypes([platformType], [childDefault], '8');
  assert.deepEqual(
    result.filter(({ is_default: isDefault }) => isDefault).map(({ member_type_key: key }) => key),
    ['student'],
  );
  assert.equal(result.find(({ member_type_key: key }) => key === 'alumni')?.is_default, false);
});

test('MemberTypeService blocks deletion while a type is assigned', async () => {
  const repository: MemberTypeRepository = {
    list: async () => [platformType],
    listEffective: async () => [],
    get: async () => ({ ...platformType, is_default: false }),
    save: async () => platformType,
    assign: async () => assert.fail('assign must not run'),
    delete: async () => { throw new MemberTypeConflictError('An assigned member type cannot be deleted.'); },
  };
  const service = new MemberTypeService(repository, { can_manage: async () => true });
  await assert.rejects(
    service.delete({ scope_type: 'platform' }, {
      user_id: '1', platform_admin: true, network_admin: false,
    }, 'alumni', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
    MemberTypeConflictError,
  );
});
